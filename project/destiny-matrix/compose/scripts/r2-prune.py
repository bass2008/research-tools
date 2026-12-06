import os
import re
import sys

import boto3

keep = int(sys.argv[1]) if len(sys.argv) > 1 else 10
if keep < 1:
    raise SystemExit("keep must be at least 1")

s3 = boto3.client("s3", endpoint_url=os.environ["R2_ENDPOINT"], region_name="auto",
                  aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                  aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"])
bucket = os.environ.get("R2_BACKUPS_BUCKET", "arcana-backups")
copy = re.compile(r"^destiny-matrix/api-\d{8}-\d{4}\.db\.gz$")
# The name carries the Moscow timestamp, so name order is age order.
keys = sorted(item["Key"]
              for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix="destiny-matrix/")
              for item in page.get("Contents", []) if copy.match(item["Key"]))
old = keys[:-keep]
for start in range(0, len(old), 1000):
    result = s3.delete_objects(Bucket=bucket, Delete={"Objects": [{"Key": k} for k in old[start:start + 1000]]})
    if result.get("Errors"):
        raise SystemExit(f"не удалились: {[e['Key'] for e in result['Errors']]}")
print(f"  копий в R2: {len(keys) - len(old)}, удалено старых: {len(old)}")
