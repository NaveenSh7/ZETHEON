#!/usr/bin/env bash
# Every night on the server (cron, see deploy/README.md): the database and every photo, to S3.
# The S3 bucket keeps 30 days of database copies, and a deleted or changed photo for 30 days.
set -euo pipefail
cd "$(dirname "$0")"
set -a
. /etc/zetheon/backup.env # BACKUP_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
set +a

stamp=$(date -u +%Y-%m-%d)
name="zetheon-$stamp.db"
# The site's own database library makes the copy, so it's whole even while people use the site.
rm -f "/srv/zetheon/backups/$name" "/srv/zetheon/backups/$name.gz"
docker compose exec -T web node scripts/backup-db.mjs "/data/backups/$name"
gzip "/srv/zetheon/backups/$name"

s3() {
  docker run --rm -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION=ap-south-1 \
    -v /srv/zetheon:/srv/zetheon:ro amazon/aws-cli "$@"
}
s3 s3 cp "/srv/zetheon/backups/$name.gz" "s3://$BACKUP_BUCKET/database/$name.gz" --only-show-errors
s3 s3 sync /srv/zetheon/uploads "s3://$BACKUP_BUCKET/photos/" --delete --only-show-errors

# A few nights are kept on the server too, for a quick restore.
find /srv/zetheon/backups -name 'zetheon-*.db.gz' -mtime +3 -delete
echo "$(date -u +%FT%TZ) backed up $name and the photos to $BACKUP_BUCKET"
