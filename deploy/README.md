# Putting Zetheon online (AWS, Mumbai)

The website runs on one small Lightsail server that's always on, which costs at most $12 a month. The
model runs on AWS Lambda, which only runs while a photo is being named and is billed only then.
It's free for roughly the first 20,000 photos each month. The database and photos stay on the
server's disk. Lightsail snapshots the whole server every night, and a copy of the database and
the photos goes to S3 every night too.

```
Visitors ──https──▶ Lightsail server (2 GB)            ──a photo, with the key──▶ Lambda (5 GB)
                    Caddy (https) → website                                    the model
                    /srv/zetheon: database, photos
                         └── every night ──▶ S3 bucket (backups)
```

Do everything in the **Asia Pacific (Mumbai) `ap-south-1`** region. Pick it at the top right of
the AWS console before each step.

Files in this folder:

| File                              | What it is                                        |
| --------------------------------- | ------------------------------------------------- |
| `../Dockerfile`                   | Packages the website                              |
| `../identifier/lambda.Dockerfile` | Packages the model for Lambda                     |
| `docker-compose.yml`              | Runs the website and Caddy together on the server |
| `Caddyfile`                       | Caddy's settings: https for your domain           |
| `site.env.example`                | The live site's settings, to fill in              |
| `backup.sh`                       | The nightly backup, run on the server by cron     |

## What it costs (Mumbai prices, checked December 2026)

| Part                   | Price                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| Lightsail server, 2 GB | $0.016 an hour, never more than $12 a month                                                    |
| Lambda (the model)     | free up to 400,000 GB-seconds a month (about 20,000 photos), then about $0.33 per 1,000 photos |
| Model storage (ECR)    | $0.10 per GB a month: about $0.30                                                              |
| Server snapshots       | $0.05 per GB a month                                                                           |
| S3 backups             | $0.025 per GB a month: cents                                                                   |
| Domain                 | paid yearly to whoever you buy it from                                                         |

## 1. AWS account and a cost alert

1. Sign up at aws.amazon.com and choose the **Paid plan**. It gets the same free credits as the
   Free plan, but the Free plan closes the account (and the site) when the credits run out or
   after six months.
2. **Billing and Cost Management → Budgets → Create budget**. Choose **Use a template → Monthly
   cost budget**, set **$15**, and enter your email. AWS emails you when the month's costs pass
   85% of it, or look set to pass it.

## 2. The model on Lambda

You need Docker Desktop running and the model downloaded (`npm run identifier:setup`).

### Upload the model's package to ECR

1. **ECR (Elastic Container Registry) → Create repository**. Name it `zetheon-identifier`, keep
   it private, and create it.
2. Open it, then **View push commands**. Run the first command (the login) in a terminal.
3. Build the package from the project folder. Use this command, **not** the build command ECR
   shows: Lambda refuses images built without `--platform` and `--provenance`.

   ```bash
   docker build --platform linux/amd64 --provenance=false -f identifier/lambda.Dockerfile -t zetheon-identifier identifier
   ```

4. Run ECR's tag and push commands. The first upload is about 3 GB, so it takes a while.
5. Optional, to save storage: in the repository, under **Lifecycle policy**, add a rule that keeps
   only the 2 newest images.

### Make the Lambda function

1. **Lambda → Create function → Container image**. Name it `zetheon-identifier`, **Browse
   images** and pick the one you pushed, keep **x86_64**, and create it.
2. **Configuration → General configuration → Edit**: **Memory 5120 MB**, **Timeout 2 min**.
3. **Configuration → Environment variables → Edit**, and add:
   - `IDENTIFIER_KEY`: a long random secret. Make one in a terminal with
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it for
     step 5.
   - `IDENTIFIER_THREADS` = `3` (5 GB of memory comes with about 3 processors).
4. **Configuration → Concurrency → Edit → Reserve concurrency: 5**. This means a flood of photos
   can't run up a bill. New accounts can't set it, but their own limit of 10 caps it anyway.
5. **Configuration → Function URL → Create function URL**, auth type **NONE**. Anyone can reach
   the address, but it only answers requests that carry the key. Copy the URL.
6. Check it: open `<function URL>/health` in a browser. `{"error":"Wrong or missing key"}` means
   it's running. The first time can take up to a minute.
7. Optional: **CloudWatch → Log groups → /aws/lambda/zetheon-identifier → Edit retention: 2
   weeks**, so its logs aren't kept forever.

When the model changes later, build and push again, then in the function choose **Image →
Deploy new image**.

## 3. The backup bucket (S3)

1. **S3 → Create bucket**, named something like `zetheon-backups-<your name>`. Keep **Block all
   public access** on. Turn **Bucket Versioning** on, and create it.
2. Open it, then **Management → Create lifecycle rule** twice:
   - `database-copies`: limit it to the prefix `database/`, and choose **Expire current
     versions** after **30 days**.
   - `old-photos`: applies to all objects. Choose **Permanently delete noncurrent versions**
     after **30 days**. A photo deleted from the site then stays in the backup for 30 days.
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

## 4. The server (Lightsail)

1. **Lightsail → Create instance**: region **Mumbai, zone A**, **Linux/Unix**, **OS Only →
   Ubuntu 24.04 LTS**.
2. Tick **Enable automatic snapshots** and choose a night-time hour.
3. Choose the **$12** plan (2 GB memory, 2 vCPUs, 60 GB). Name it `zetheon-web` and create it.
4. **Networking**:
   - **Create static IP** and attach it to `zetheon-web`. It's free while it's attached.
   - Under **IPv4 Firewall → Add rule**, add **HTTPS (TCP 443)**. SSH (22) and HTTP (80) are
     already open.
5. If you have a domain: where you bought it, add two **A records** pointing to the static IP,
   one for the domain itself (`@`) and one for `www`. It can take from a few minutes to a few
   hours to take effect. No domain yet? Skip this and see
   [Before you have a domain](#before-you-have-a-domain).

### Set the server up

Open the server's **Connect using SSH** (it opens a terminal in the browser), and run:

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 docker-buildx git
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
- `IDENTIFIER_URL`: the function URL from step 2, without the `/` at the end.
- `IDENTIFIER_KEY`: the key from step 2.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: the same as in your `.env`. In Google Cloud
  Console, add `https://<your domain>/auth/google/callback` to the OAuth client's redirect URIs.
- `ADMIN_EMAILS`, and a new long `ADMIN_PASSWORD`. Don't use the one from your computer.
- `CONTACT_EMAIL`, `CONTACT_PHONE` and `CONTACT_INSTAGRAM`, for the About page.

To save, press Ctrl+O, then Enter, then Ctrl+X. Then run `chmod 600 /etc/zetheon/site.env`.

## 6. Nightly backups

Create the backup settings, again with `nano /etc/zetheon/backup.env`:

```
BACKUP_BUCKET=<your bucket's name>
AWS_ACCESS_KEY_ID=<from step 3>
AWS_SECRET_ACCESS_KEY=<from step 3>
```

Then run `chmod 600 /etc/zetheon/backup.env`, and turn on the nightly run. This runs at 2:30 in
the morning India time, which is 21:00 on the server's UTC clock:

```bash
echo '0 21 * * * root bash /opt/zetheon/app/deploy/backup.sh >> /var/log/zetheon-backup.log 2>&1' | sudo tee /etc/cron.d/zetheon-backup
```

## 7. Put the site online

Get the code onto the server, into `/opt/zetheon/app`, in either of two ways:

- **With git (easiest to update):** push the project to a private GitHub repository, then on
  the server run `git clone <repository address> /opt/zetheon/app`.
- **Without git:** zip the project folder, leaving out `node_modules`, `.next`, `.git`,
  `identifier/model`, `data/zetheon.db*`, `data/uploads` and `.env`. In the browser terminal,
  upload the zip with the upload button, then run
  `sudo apt-get install -y unzip && unzip <file>.zip -d /opt/zetheon/app`.

Then start it:

```bash
cd /opt/zetheon/app/deploy
docker compose up -d --build
```

The first build takes a few minutes. Once the domain points at the server, Caddy gets the https
certificate by itself, and the site is live at `https://<your domain>`.

The site starts with no Zetheon sightings, accounts or communities. The open records load by
themselves on the first start: 4,742 iNaturalist sightings and 26,577 species pages, from the
files in `data/seed/`. Nothing from your computer's database or photos goes to the server.

Check it from a phone. The camera, the location, and an iPhone photo should all work. Then check
the backup once by hand: `sudo bash /opt/zetheon/app/deploy/backup.sh`. The bucket should then
have `database/` and `photos/` folders.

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

Nothing is lost: the database and photos stay where they are. People who were logged in on the
sslip.io address have to log in again on the domain.

## Updating the site

Get the new code onto the server: `git pull` in `/opt/zetheon/app`, or a new zip. Then:

```bash
cd /opt/zetheon/app/deploy && docker compose up -d --build && docker image prune -f
```

## Looking after it

On the server:

| To                         | Run                                                                |
| -------------------------- | ------------------------------------------------------------------ |
| See if the site is running | `cd /opt/zetheon/app/deploy && docker compose ps`                  |
| See the site's messages    | `cd /opt/zetheon/app/deploy && docker compose logs --tail 100 web` |
| Restart it                 | `cd /opt/zetheon/app/deploy && docker compose restart`             |
| See last night's backup    | `tail /var/log/zetheon-backup.log`                                 |
| Make a backup now          | `sudo bash /opt/zetheon/app/deploy/backup.sh`                      |

The model's messages are in **CloudWatch → Log groups → /aws/lambda/zetheon-identifier**.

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

- After a quiet spell, the first photo takes longer, about 20 to 40 seconds, while Lambda loads
  the model. The site wakes the model as soon as someone opens the Identify page, and says so if
  it's still waking. After that, a photo takes 3 to 5 seconds.
- Never commit `site.env`, `backup.env`, the identifier key or the access key. They hold
  passwords.
