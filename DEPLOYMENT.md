# Oracle Always Free Deployment

## 1. Safety first

- Do not create a paid database, load balancer, block volume, instance, or backup service.
- Keep application releases under `/opt/erp/releases`, with `/opt/erp/current` as a symlink.
- Keep PostgreSQL data and backups under `/srv/erp-data`, not under the release directory.
- Enable Oracle billing alerts and cost analysis, but treat them as notifications, not hard limits.
- Do not deploy if Oracle reports any required resource outside the Always Free allowance.

## 2. Ubuntu ARM64 or AMD64 server preparation

```bash
sudo apt update
sudo apt install -y nodejs npm postgresql nginx
sudo useradd --system --home /opt/erp --shell /usr/sbin/nologin erp
sudo mkdir -p /opt/erp/releases /opt/erp/deployment \
  /srv/erp-data/postgresql /srv/erp-data/documents /srv/erp-data/uploads /srv/erp-data/backups
sudo chown -R erp:erp /opt/erp /srv/erp-data
```

PostgreSQL 12 or newer is required. Create a least-privileged application role and database:

```bash
sudo -u postgres psql
CREATE ROLE erp_app LOGIN PASSWORD 'replace-with-a-long-random-password';
CREATE DATABASE mpee_erp OWNER erp_app;
\q
```

Generate the server session secret:

```bash
openssl rand -base64 48
```

Get the administrator computer’s public IP address and create `/opt/erp/deployment/erp.env`. The setup page is open only to this IP until first-admin creation completes:

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://erp_app:CHANGE_ME@127.0.0.1:5432/mpee_erp
SESSION_SECRET=CHANGE_ME_TO_AT_LEAST_32_RANDOM_CHARACTERS
INITIAL_ADMIN_SETUP_ALLOWED_IP=YOUR_ADMIN_PUBLIC_IP
DB_POOL_MAX=8
ALLOWED_ORIGIN=https://erp.example.com
```

Restrict it:

```bash
chmod 600 /opt/erp/deployment/erp.env
chown erp:erp /opt/erp/deployment/erp.env
```

## 3. Deploy a GitHub release

```bash
cd /opt/erp/releases
sudo -u erp git clone https://github.com/USER/REPOSITORY.git ERP_VERSION
cd ERP_VERSION
sudo -u erp npm ci --legacy-peer-deps
sudo -u erp npm run build
sudo -u erp npm run db:migrate
sudo ln -sfn /opt/erp/releases/ERP_VERSION /opt/erp/current
sudo cp deployment/erp.service /etc/systemd/system/mpee-erp.service
sudo cp deployment/nginx-erp.conf /etc/nginx/sites-available/mpee-erp
sudo ln -sfn /etc/nginx/sites-available/mpee-erp /etc/nginx/sites-enabled/mpee-erp
sudo nginx -t
sudo systemctl enable --now postgresql nginx mpee-erp
```

Replace `USER`, `REPOSITORY`, and `ERP_VERSION` for each release. Activate only after the backup and migration checks pass.

## 4. HTTPS

Use an existing domain and a free certificate provider such as Let’s Encrypt after DNS points to the instance public IP:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d erp.example.com
```

## 5. First administrator setup and data migration

On first visit from the configured administrator IP, the ERP displays a setup screen. Enter the administrator name, username, and a password of at least 12 characters. The first administrator is created and automatically signed in. The setup endpoint can only be used once; it is disabled by a database marker after successful creation.

The setup screen carries forward any existing browser ERP data into PostgreSQL. Existing user profiles are retained but disabled so built-in sample credentials cannot be used; the new administrator can create employee logins in User Management. If PostgreSQL already contains ERP data, setup retains that server data rather than replacing it with browser data.

After sign-in, open **User & Login Access** to add employee names, usernames, temporary passwords, and the required plant roles. Share each employee’s login details privately; employees then sign in at the same ERP website.

Before migration:

1. Export a JSON backup from System Settings.
2. Verify backup JSON opens and contains the expected record counts.
3. Confirm PostgreSQL is empty for `erp_app_state`.
4. Open setup using a trusted administrator browser. On a new database, its current browser ERP state will be used as initial data.
5. Keep `INITIAL_ADMIN_SETUP_ALLOWED_IP` restricted to trusted administrators. Do not leave it set to `0.0.0.0/0` or a broad network.
6. After setup completes, remove `INITIAL_ADMIN_SETUP_ALLOWED_IP` from `erp.env` and restart the service.

The first setup is serialized in PostgreSQL and can neither be repeated nor used to overwrite an existing state after completion.

## 6. Backup and restore

Create a backup:

```bash
sudo -u postgres pg_dump -Fc -Z 9 mpee_erp > /srv/erp-data/backups/mpee-erp-before-update.dump
sha256sum /srv/erp-data/backups/mpee-erp-before-update.dump
```

Restore to a separate database before any production restore:

```bash
createdb mpee_erp_restore
pg_restore --clean --if-exists -d mpee_erp_restore /srv/erp-data/backups/mpee-erp-before-update.dump
```

Production restore is disruptive and requires stopping the ERP:

```bash
sudo systemctl stop mpee-erp
sudo -u postgres pg_restore --clean --if-exists -d mpee_erp /srv/erp-data/backups/mpee-erp-before-update.dump
sudo systemctl start mpee-erp
```

## 7. Upgrade and rollback

Before every upgrade:

```bash
sudo systemctl stop mpee-erp
sudo -u postgres pg_dump -Fc -Z 9 mpee_erp > /srv/erp-data/backups/pre-upgrade.dump
sudo systemctl start mpee-erp
```

Deploy a new release to a separate `/opt/erp/releases/ERP_VERSION` directory. Test it on the restore database before switching `/opt/erp/current`. Rollback:

```bash
sudo ln -sfn /opt/erp/releases/PREVIOUS_VERSION /opt/erp/current
sudo systemctl restart mpee-erp
```

Do not restore the database on rollback unless the new migration changed incompatible schema or data.

## 8. Resource limits

- PostgreSQL `shared_buffers`: 128 MB maximum for a 1 GB instance.
- Application memory: configured to 512 MB by the systemd unit.
- Database connection pool: maximum 8 application connections.
- Express request size: maximum 25 MB.
- Log rotation: add journald limits or `log2journal`.

Example PostgreSQL memory settings for a small instance:

```conf
shared_buffers = 128MB
effective_cache_size = 512MB
work_mem = 4MB
maintenance_work_mem = 32MB
max_connections = 40
```

## 9. Oracle cost controls

Before provisioning, verify the instance shape, boot volume, block volumes, public IP count, IAM, compartments, quotas, and budget. Never enable autoscaling or create managed databases, load balancers, NAT gateways, extra block volumes, or paid monitoring. Use Oracle Cost Analysis and billing alerts. These alerts notify; they do not cap spend.

In Oracle IAM, allow provisioning only to approved administrators and compartments. Do not grant OCI SDK credentials to the ERP process.
