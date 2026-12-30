# Putting Zetheon online (AWS, Mumbai)

Everything runs on one small Lightsail server that's always on, which costs at most $12 a month:
the website, the identifier (the AI that names photos), and Caddy for https. The identifier uses
the 8-bit form of the model, which fits beside the website and names a photo in about 3 to 4
seconds, with no waiting for anything to wake up. The database and photos stay on the server's
disk. Lightsail snapshots the whole server every night, and a copy of the database and the photos
goes to S3 every night too.

```text
Visitors ──https──▶ Lightsail server (2 GB)
                    Caddy (https) → website → identifier (8-bit model)
                    /srv/zetheon: database, photos
                         └── every night ──▶ S3 bucket (backups, and a copy of the model)
```

Do everything in the **Asia Pacific (Mumbai) `ap-south-1`** region. Pick it at the top right of
the AWS console before each step.

Files:

| File                              | What it is                                                    |
| --------------------------------- | ------------------------------------------------------------- |
| `../Dockerfile`                   | Packages the website                                          |
| `../identifier/Dockerfile`        | Packages the identifier with the 8-bit model                  |
| `../identifier/make-int8.py`      | Makes the 8-bit model from the full one                       |
| `docker-compose.yml`              | Runs the website, the identifier and Caddy together           |
| `Caddyfile`                       | Caddy's settings: https for your domain                       |
| `site.env.example`                | The live site's settings, to fill in                          |
| `backup.sh`                       | The nightly backup, run on the server by cron                 |
| `../identifier/lambda.Dockerfile` | Not used now: the full model on AWS Lambda (see Good to know) |

## What it costs (Mumbai prices, checked December 2026)

| Part                   | Price                                       |
| ---------------------- | ------------------------------------------- |
| Lightsail server, 2 GB | $0.016 an hour, never more than $12 a month |
| Server snapshots       | $0.05 per GB a month: about $1 to $2        |
| S3 backups and model   | $0.025 per GB a month: cents                |
| Domain                 | paid yearly to whoever you buy it from      |

It costs the same with no visitors: the server is billed every hour it exists, even when stopped.

## 1. AWS account and a cost alert

1. Sign up at aws.amazon.com and choose the **Paid plan**. It gets the same free credits as the
   Free plan, but the Free plan closes the account (and the site) when the credits run out or
   after six months.
2. **Billing and Cost Management → Budgets → Create budget**. Choose **Use a template → Monthly
   cost budget**, set **$15**, and enter your email. AWS emails you when the month's costs pass
   85% of it, or look set to pass it.

## 2. The bucket for backups and the model (S3)

1. **S3 → Create bucket**, named something like `zetheon-backups-<your name>`. Keep **Block all
   public access** on. Turn **Bucket Versioning** on, and create it.
2. Open it, then **Management → Create lifecycle rule** twice:
   - `database-copies`: limit it to the prefix `database/`, and choose **Expire current
     versions** after **30 days**.
   - `old-photos`: **Apply to all objects in the bucket**. Choose **Permanently delete
     noncurrent versions** after **30 days** (leave "newer versions to retain" empty), and
     **Delete expired object delete markers or incomplete multipart uploads**, ticking both,
     with **7 days** for the uploads. Don't tick **Expire current versions** here. A photo
     deleted from the site then stays in the backup for 30 days. This rule also clears out the
     database copies the first rule hides, which is why it covers the whole bucket.
3. **IAM → Users → Create user**, named `zetheon-backup`, with no console access. Then **Add
   permissions → Create inline policy → JSON**. Paste the policy below, with your bucket's name
   in place of `BUCKET`:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::BUCKET" },
       {
         "Effect": "Allow",
         "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::BUCKET/*"
       }
     ]
   }
   ```

4. Open the user → **Security credentials → Create access key → Other**. Copy both parts, for
   step 6. The key can only reach that one bucket.

## 3. The 8-bit model, into the bucket

The server is too small to make the 8-bit model itself (that needs about 6 GB of memory), so it
is made on a computer and kept in the bucket, from where the server fetches it.

1. On your computer, with the full model downloaded (`npm run identifier:setup`):

   ```bash
   pip install onnx==1.24.0 onnxruntime==1.32.0
   python identifier/make-int8.py
   ```

   It takes about five minutes and writes `identifier/model/vision-int8.onnx` (2 MB) and
   `identifier/model/vision-int8.bin` (637 MB).

2. Upload both files to the bucket, into a folder named `model/`: in the S3 console, **Create
   folder** `model`, open it, then **Upload**. On a slow or patchy connection, the AWS
   command-line tool is steadier, because it resends only the pieces that fail:
   `aws s3 cp identifier/model/vision-int8.bin s3://<bucket>/model/`.

The copy made on 30 December 2026, the one tested on 300 photos, has this fingerprint
(`sha256sum vision-int8.bin`):
`caa399903e8025a5369bd6f943bbcfc752bb56ff6671199362a804b13e86b750`.

## 4. The server (Lightsail)

1. **Lightsail → Create instance**: region **Mumbai, zone A**, **Linux/Unix**, **OS Only →
   Ubuntu 24.04 LTS**.
2. Tick **Enable automatic snapshots** and choose a night-time hour.
3. Choose **Dual-stack** and the **$12** plan (2 GB memory, 2 vCPUs, 60 GB). Name it
   `zetheon-web` and create it.
4. **Networking**:
   - **Create static IP** and attach it to `zetheon-web`. It's free while it's attached.
   - Under **IPv4 Firewall → Add rule**, add **HTTPS (TCP 443)**, and the same under **IPv6
     Firewall**. SSH (22) and HTTP (80) are already open on both.
5. If you have a domain: where you bought it, add two **A records** pointing to the static IP,
   one for the domain itself (`@`) and one for `www`. You can add two **AAAA records** for the
   server's IPv6 address the same way (shown on the instance's **Networking** tab). It can take
   from a few minutes to a few hours to take effect. No domain yet? Skip this and see
   [Before you have a domain](#before-you-have-a-domain).

### Set the server up

Open the server's **Connect using SSH** (it opens a terminal in the browser), and run:

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 docker-buildx git unzip
sudo usermod -aG docker ubuntu

# 2 GB of swap, so building the site has room on a 2 GB server
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# The database and photos (1000 is the website's user inside its container),
# the code, and the settings with passwords
sudo mkdir -p /srv/zetheon/uploads /srv/zetheon/backups && sudo chown -R 1000:1000 /srv/zetheon
sudo mkdir -p /opt/zetheon /etc/zetheon && sudo chown ubuntu:ubuntu /opt/zetheon /etc/zetheon
sudo chmod 700 /etc/zetheon
```

Close the terminal and connect again, so Docker works without `sudo`.

## 5. The site's settings

On the server, create the settings file:

```bash
nano /etc/zetheon/site.env
```

Paste the contents of `site.env.example` and fill it in:

- `DOMAIN` and `SITE_URL`: your domain, or the stand-in address from
  [Before you have a domain](#before-you-have-a-domain).
- `IDENTIFIER_KEY`: a long random secret, which the website shows the identifier. Make one with
  `openssl rand -hex 32`.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: the same as in your `.env`. In Google Cloud
  Console, add `https://<your domain>/auth/google/callback` to the OAuth client's redirect URIs.
- `ADMIN_EMAILS`, and a new long `ADMIN_PASSWORD`. Don't use the one from your computer.
- `CONTACT_EMAIL`, `CONTACT_PHONE` and `CONTACT_INSTAGRAM`, for the About page.

Leave out `IDENTIFIER_URL`: `docker-compose.yml` points the website at the identifier itself.

To save, press Ctrl+O, then Enter, then Ctrl+X. Then run `chmod 600 /etc/zetheon/site.env`.

## 6. Nightly backups

Create the backup settings, again with `nano /etc/zetheon/backup.env`:

```ini
BACKUP_BUCKET=<your bucket's name>
AWS_ACCESS_KEY_ID=<from step 2>
AWS_SECRET_ACCESS_KEY=<from step 2>
```

Then run `chmod 600 /etc/zetheon/backup.env`, and turn on the nightly run. This runs at 2:30 in
the morning India time, which is 21:00 on the server's UTC clock:

```bash
echo '0 21 * * * root bash /opt/zetheon/app/deploy/backup.sh >> /var/log/zetheon-backup.log 2>&1' | sudo tee /etc/cron.d/zetheon-backup
```

## 7. Put the site online

Get the code onto the server, into `/opt/zetheon/app`, in either of two ways:

- **With git (needed for deploys from GitHub):** on the server run
  `git clone <repository address> /opt/zetheon/app`. For a private repository, set up its
  read-only key first ("Setting it up again", point 5, under Updating the site).
- **Without git:** zip the project folder, leaving out `node_modules`, `.next`, `.git`,
  `identifier/model/vision*`, `data/zetheon.db*`, `data/uploads` and `.env`. Upload it from
  your computer with Lightsail's SSH key (**Account → SSH keys**, the default key for Mumbai):
  `scp -i <key>.pem <file>.zip ubuntu@<static IP>:/opt/zetheon/`, then on the server
  `unzip -q -o /opt/zetheon/<file>.zip -d /opt/zetheon/app`.

Fetch the 8-bit model from the bucket, with the backup key, and check it arrived whole:

```bash
B=$(sed -n 's/^BACKUP_BUCKET=//p' /etc/zetheon/backup.env)
docker run --rm --env-file /etc/zetheon/backup.env -e AWS_DEFAULT_REGION=ap-south-1 \
  -v /opt/zetheon/app/identifier/model:/model amazon/aws-cli \
  s3 cp "s3://$B/model/" /model/ --recursive --exclude "*" --include "vision-int8.*"
sha256sum /opt/zetheon/app/identifier/model/vision-int8.bin
```

The fingerprint should match the one in step 3. Then start everything:

```bash
cd /opt/zetheon/app/deploy
docker compose up -d --build
```

The first build takes 5 to 10 minutes. Once the domain points at the server, Caddy gets the
https certificate by itself, and the site is live at `https://<your domain>`.

The site starts with no Zetheon sightings, accounts or communities. The open records load by
themselves on the first start: 4,742 iNaturalist sightings and 26,577 species pages, from the
files in `data/seed/`. Nothing from your computer's database or photos goes to the server.

Check it from a phone. The camera, the location, naming a photo, and an iPhone photo should all
work. Then check the backup once by hand: `sudo bash /opt/zetheon/app/deploy/backup.sh`. The
bucket should then have a `database/` folder, and `photos/` once someone has added a photo.

## Before you have a domain

You can go live without one. [sslip.io](https://sslip.io) is a free service that gives every IP
address a name. If the static IP is `13.200.45.67`, the name is `13-200-45-67.sslip.io`, which
already points at your server, so there's nothing to set up. Caddy gets a real https
certificate for it, so the camera and location work on phones (browsers only allow them over
https).

In `/etc/zetheon/site.env`, use:

```ini
DOMAIN=13-200-45-67.sslip.io
SITE_URL=https://13-200-45-67.sslip.io
```

Put your own static IP in, with dashes instead of dots. For Google login, add
`https://13-200-45-67.sslip.io/auth/google/callback` to the redirect URIs. If Google refuses
that address, leave login until the domain is ready; identifying and browsing work without it.

If the https page doesn't come up within a few minutes, `docker compose logs caddy` (run in
`/opt/zetheon/app/deploy`) says why.

### When you get your domain

1. Add the two A records (step 4, point 5) and wait until the domain opens the server.
2. In `/etc/zetheon/site.env`, change `DOMAIN` and `SITE_URL` to the domain.
3. In Google Cloud Console, add `https://<your domain>/auth/google/callback` to the redirect
   URIs. You can remove the sslip.io one.
4. Restart: `cd /opt/zetheon/app/deploy && docker compose up -d --force-recreate`.
5. In `.github/workflows/deploy.yml`, change `SITE` to `https://<your domain>`, so the check
   after each deploy looks at the right address. Commit and push it.

Nothing is lost: the database and photos stay where they are. People who were logged in on the
sslip.io address have to log in again on the domain.

## Updating the site

Push to `main` on GitHub. GitHub then checks the code (lint, types, tests and a build), and if
everything passes it updates the server and checks the live site. That takes about 10 to 15
minutes; follow it in the repository's **Actions** tab. If a check fails, nothing changes on the
server, and GitHub emails you. A pull request gets the same checks but is never deployed.

The old version keeps running while the new one builds, so the site is down only for a few
seconds. Database changes in the new code are applied by themselves when it starts. To deploy
again without a new push: **Actions → Check and deploy → Run workflow**.

### How the deploy works

The workflow is `.github/workflows/deploy.yml`. It logs in to the server with its own SSH key.
That key can only run one command, set in the server's `~/.ssh/authorized_keys`:

```text
cd /opt/zetheon/app && git fetch --quiet origin main && git reset --quiet --hard origin/main && cd deploy && docker compose up -d --build --remove-orphans && docker image prune -f && docker builder prune -f --max-used-space 6GB && git log -1 --format="Live: %h %s"
```

Its line there starts `command="…",restrict ssh-ed25519 …`. Even if the key leaked, it couldn't
open a shell or run anything else. Changes made by hand in `/opt/zetheon/app` are overwritten on
the next deploy; the model files, settings, database and photos are not in git, so they stay.

### Setting it up again (a new server or a new key)

1. On your computer: `ssh-keygen -t ed25519 -N "" -C github-actions-deploy -f deploy-key`.
2. On the server, add one line to `~/.ssh/authorized_keys`: `command="<the command above>",restrict`,
   a space, then the contents of `deploy-key.pub`.
3. On GitHub, **Settings → Secrets and variables → Actions → New repository secret**: name
   `DEPLOY_SSH_KEY`, value the whole of the `deploy-key` file. Then delete both key files from
   your computer.
4. For a new server, change `SERVER` and `SERVER_KEY` at the top of the workflow. `SERVER_KEY`
   is the output of `cat /etc/ssh/ssh_host_ed25519_key.pub` on the server, without the last word.
5. `/opt/zetheon/app` must be a git copy of the repository (step 7). If the repository is
   private, the server also needs a read-only key: make one on the server with `ssh-keygen`,
   add the `.pub` under the repository's **Settings → Deploy keys**, and use the repository's
   `git@github.com:…` address.

### Updating by hand

If GitHub is down, or for a change that isn't in git yet, run on the server:

```bash
cd /opt/zetheon/app && git pull && cd deploy && docker compose up -d --build && docker image prune -f
```

## Looking after it

On the server:

| To                            | Run                                                                       |
| ----------------------------- | ------------------------------------------------------------------------- |
| See if the site is running    | `cd /opt/zetheon/app/deploy && docker compose ps`                         |
| See the site's messages       | `cd /opt/zetheon/app/deploy && docker compose logs --tail 100 web`        |
| See the identifier's messages | `cd /opt/zetheon/app/deploy && docker compose logs --tail 100 identifier` |
| See memory use                | `docker stats --no-stream`                                                |
| Restart it                    | `cd /opt/zetheon/app/deploy && docker compose restart`                    |
| See last night's backup       | `tail /var/log/zetheon-backup.log`                                        |
| Make a backup now             | `sudo bash /opt/zetheon/app/deploy/backup.sh`                             |

## Getting data back

- **The whole server**: in Lightsail, open the server's **Snapshots** tab and create a new server
  from a snapshot. Then attach the static IP to it.
- **Only the database**: the server keeps the last few nights in `/srv/zetheon/backups`, and S3
  keeps 30 days under `database/`. Put the copy you want in place, then start the site again:

  ```bash
  cd /opt/zetheon/app/deploy && docker compose stop web
  sudo rm -f /srv/zetheon/zetheon.db-wal /srv/zetheon/zetheon.db-shm
  sudo sh -c 'gunzip -c /srv/zetheon/backups/<the copy>.db.gz > /srv/zetheon/zetheon.db'
  sudo chown 1000:1000 /srv/zetheon/zetheon.db
  docker compose start web
  ```

- **Photos**: S3 keeps every photo under `photos/`. A deleted or replaced photo stays for 30 days.

## Good to know

- Photos are named one at a time. If two people send one at the same moment, the second waits a
  few seconds more.
- After the site is updated or restarted, the first photo or two can take longer while the model
  is read back into memory.
- The full model is kept in ECR as the image `zetheon-identifier:full-model-2026-12-30`, built
  from `identifier/lambda.Dockerfile` for AWS Lambda. Lambda turned out too slow to start with
  a 2.5 GB model (over two minutes), which is why the 8-bit model on the server is used instead.
- Never commit `site.env`, `backup.env`, the identifier key or the access key. They hold
  passwords.
