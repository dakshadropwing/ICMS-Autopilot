#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — Provision AWS RDS PostgreSQL 16 Multi-AZ Instance
#  Architecture: AWS RDS PostgreSQL 16, Multi-AZ High Availability
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

AWS_REGION="${AWS_REGION:-ap-south-1}"
DB_INSTANCE_ID="${DB_INSTANCE_ID:-uniex-production-db}"
DB_INSTANCE_CLASS="${DB_INSTANCE_CLASS:-db.t4g.medium}"
ALLOCATED_STORAGE="${ALLOCATED_STORAGE:-50}"
MAX_ALLOCATED_STORAGE="${MAX_ALLOCATED_STORAGE:-500}"
MASTER_USERNAME="${MASTER_USERNAME:-uniex_admin}"
DB_NAME="${DB_NAME:-uniex}"

echo "=========================================================="
echo "  UniEx Cloud Infrastructure: Provision AWS RDS Multi-AZ"
echo "  Region: $AWS_REGION | Engine: PostgreSQL 16.3"
echo "=========================================================="

if ! command -v aws &> /dev/null; then
  echo "Error: AWS CLI is not installed or not in PATH."
  echo "Please install AWS CLI v2 or configure your credentials."
  exit 1
fi

echo "Checking if RDS instance '$DB_INSTANCE_ID' already exists..."
if aws rds describe-db-instances --db-instance-identifier "$DB_INSTANCE_ID" --region "$AWS_REGION" 2>/dev/null; then
  echo "RDS instance '$DB_INSTANCE_ID' already exists."
  RDS_ENDPOINT=$(aws rds describe-db-instances \
    --db-instance-identifier "$DB_INSTANCE_ID" \
    --region "$AWS_REGION" \
    --query "DBInstances[0].Endpoint.Address" \
    --output text)
  echo "Endpoint: $RDS_ENDPOINT"
  exit 0
fi

# Prompt or generate password if not provided in environment
if [ -z "${MASTER_PASSWORD:-}" ]; then
  MASTER_PASSWORD=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9!#%^&*()-_=+' | head -c 20)
  echo "Generated secure master password: $MASTER_PASSWORD"
  echo "SAVE THIS PASSWORD IN A SECURE SECRETS VAULT IMMEDIATELY."
fi

echo "Creating RDS PostgreSQL 16 Multi-AZ Instance..."
aws rds create-db-instance \
  --db-instance-identifier "$DB_INSTANCE_ID" \
  --db-instance-class "$DB_INSTANCE_CLASS" \
  --engine postgres \
  --engine-version "16.3" \
  --master-username "$MASTER_USERNAME" \
  --master-user-password "$MASTER_PASSWORD" \
  --allocated-storage "$ALLOCATED_STORAGE" \
  --max-allocated-storage "$MAX_ALLOCATED_STORAGE" \
  --storage-type gp3 \
  --multi-az \
  --backup-retention-period 7 \
  --preferred-backup-window "02:00-03:00" \
  --preferred-maintenance-window "Sun:03:30-Sun:04:30" \
  --auto-minor-version-upgrade \
  --copy-tags-to-snapshot \
  --deletion-protection \
  --db-name "$DB_NAME" \
  --region "$AWS_REGION" \
  --tags Key=Project,Value=UniEx Key=Environment,Value=Production

echo "Waiting for DB instance to become available (this typically takes 10-15 minutes for Multi-AZ)..."
aws rds wait db-instance-available --db-instance-identifier "$DB_INSTANCE_ID" --region "$AWS_REGION"

RDS_ENDPOINT=$(aws rds describe-db-instances \
  --db-instance-identifier "$DB_INSTANCE_ID" \
  --region "$AWS_REGION" \
  --query "DBInstances[0].Endpoint.Address" \
  --output text)

echo "=========================================================="
echo "  RDS Instance Ready!"
echo "  Endpoint: $RDS_ENDPOINT"
echo "  Port:     5432"
echo "  Database: $DB_NAME"
echo "  Username: $MASTER_USERNAME"
echo "=========================================================="
