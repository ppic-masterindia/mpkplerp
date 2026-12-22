# Oracle Always Free Deployment

## 1. Safety first

- Do not create a paid database, load balancer, block volume, instance, or backup service.
- Keep application releases under `/opt/erp/releases`, with `/opt/erp/current` as a symlink.
- Keep PostgreSQL's distro-managed data directory on persistent server storage, and keep backups outside the release directory under `/srv/erp-data/backups`.
- Enable Oracle billing alerts and cost analysis, but treat them as notifications, not hard limits.
- Do not deploy if Oracle reports any required resource outside the Always Free allowance.

## 2. Ubuntu ARM64 or AMD64 server preparation

```bash
sudo apt update
sudo apt install -y postgresql nginx
sudo useradd --system --home /opt/erp --shell /usr/sbin/nologin erp
sudo mkdir -p /opt/erp/releases /opt/erp/deployment \
  /srv/erp-data/documents /srv/erp-data/uploads /srv/erp-data/backups
sudo chown -R erp:erp /opt/erp /srv/erp-data
```

Install Node.js 22 LTS from the server administrator's approved package source. Vite 8 requires Node.js `^20.19.0` or `>=22.12.0`; confirm with `node --version` before building. PostgreSQL 12 or newer is required. The Ubuntu PostgreSQL package uses its managed data directory outside `/opt/erp/releases`; confirm it resides on persistent storage. Create a least-privileged application role and database:

```bash
sudo -u postgres psql
CREATE ROLE erp_app LOGIN PASSWORD 'replace-with-a-long-random-password';
CREATE DATABASE mpee_erp OWNER erp_app;
\q
```

Get the administrator computer’s public IP address and create `/opt/erp/deployment/erp.env`. The setup page is open only to this IP until first-admin creation completes:

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://erp_app:CHANGE_ME@127.0.0.1:5432/mpee_erp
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
sudo -u erp git clone https://github.com/ppic-masterindia/mpkplerp.git ERP_VERSION
cd ERP_VERSION
sudo -u erp node --version
sudo -u erp npm ci
sudo -u erp npm run lint
sudo -u erp npm test
sudo -u erp npm run build
sudo -u erp bash -c 'set -a; . /opt/erp/deployment/erp.env; set +a; cd /opt/erp/releases/ERP_VERSION; npm run db:migrate'
sudo ln -sfn /opt/erp/releases/ERP_VERSION /opt/erp/current
sudo cp deployment/erp.service /etc/systemd/system/mpee-erp.service
sudo cp deployment/nginx-erp.conf /etc/nginx/sites-available/mpee-erp
sudo ln -sfn /etc/nginx/sites-available/mpee-erp /etc/nginx/sites-enabled/mpee-erp
sudo nginx -t
sudo systemctl enable --now postgresql nginx mpee-erp
```

`npm ci` downloads SheetJS `xlsx` from the official `cdn.sheetjs.com` tarball URL pinned in `package-lock.json`; deployment hosts must allow HTTPS access to that host.

Replace `ERP_VERSION` with a unique release directory name. `db:migrate` only creates missing ERP tables and an index; it does not drop tables or delete existing ERP data. Activate only after the backup and migration checks pass.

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
6. Nginx forwards the connecting client IP to the loopback-only Express proxy trust; confirm the configured IP is the administrator's public egress IP. After setup completes, remove `INITIAL_ADMIN_SETUP_ALLOWED_IP` from `erp.env` and restart the service.

The first setup is serialized in PostgreSQL and can neither be repeated nor used to overwrite an existing state after completion.

## 6. Backup and restore

The backup script writes PostgreSQL custom-format `.dump` files to the persistent data directory, verifies the archive listing, uses a same-directory temporary file, and refuses to overwrite an existing backup:

```bash
sudo -u erp env DB_NAME=mpee_erp DB_USER=erp_app bash /opt/erp/current/deployment/backup.sh
```

Set up the PostgreSQL client credentials for the `erp` OS account using a protected `.pgpass` file, or run the script as an authorized PostgreSQL backup role. Verify the printed checksum and copy the backup off-instance using the organization's approved storage. Restore only to a new, isolated database first:

```bash
sudo -u postgres env DB_USER=postgres PRODUCTION_DB_NAME=mpee_erp bash \
  /opt/erp/current/deployment/restore-test.sh \
  /srv/erp-data/backups/NAME.dump mpee_erp_restore
```

The restore script refuses the configured production database and requires the target database not to exist; it does not drop or clean any database. Verify record counts and application behavior on the isolated restore. A production recovery needs an explicitly reviewed recovery plan and a verified pre-restore backup; do not use `pg_restore --clean` or `--if-exists` against production.

## 7. Upgrade and rollback

Before every upgrade:

```bash
sudo -u erp env DB_NAME=mpee_erp DB_USER=erp_app bash /opt/erp/current/deployment/backup.sh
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
- Authentication sessions are held in the single Node.js process memory and are invalidated on restart; users must sign in again after service restarts.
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
