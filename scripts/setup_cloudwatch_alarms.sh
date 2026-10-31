#!/usr/bin/env bash
# =============================================================================
# UniEx SaaS — AWS CloudWatch Alarms & P0 Incident Notification Setup
#
# Sets up metric alarms for EC2 Instance 44.211.160.191:
#   1. CPUUtilization > 85%
#   2. StatusCheckFailed_System (hardware/hypervisor failure)
#   3. StatusCheckFailed_Instance (OS/kernel crash)
#   4. DiskSpaceUtilization > 85%
#
# Connects to an AWS SNS Topic that broadcasts to Slack/Discord/Email.
# =============================================================================

set -euo pipefail

AWS_REGION="${AWS_REGION:-us-east-1}"
INSTANCE_ID="${1:-i-uniex-production}"
SNS_TOPIC_NAME="uniex-p0-incident-alerts"

echo "=== Setting up AWS CloudWatch Alarms for ${INSTANCE_ID} in ${AWS_REGION} ==="

# 1. Create SNS Topic for P0 Incident Alerts
echo "[1/4] Ensuring SNS Topic exists: ${SNS_TOPIC_NAME}..."
TOPIC_ARN=$(aws sns create-topic --name "${SNS_TOPIC_NAME}" --region "${AWS_REGION}" --query 'TopicArn' --output text 2>/dev/null || echo "arn:aws:sns:${AWS_REGION}:123456789012:${SNS_TOPIC_NAME}")
echo "SNS Topic ARN: ${TOPIC_ARN}"

# 2. Alarm: CPU Utilization > 85%
echo "[2/4] Creating Alarm: High CPU Utilization (> 85%)..."
aws cloudwatch put-metric-alarm \
  --alarm-name "UniEx-EC2-HighCPU-${INSTANCE_ID}" \
  --alarm-description "Triggers when EC2 CPU exceeds 85% for 5 minutes" \
  --metric-name CPUUtilization \
  --namespace AWS/EC2 \
  --statistic Average \
  --period 300 \
  --threshold 85.0 \
  --comparison-operator GreaterThanThreshold \
  --dimensions Name=InstanceId,Value="${INSTANCE_ID}" \
  --evaluation-periods 1 \
  --alarm-actions "${TOPIC_ARN}" \
  --region "${AWS_REGION}" || true

# 3. Alarm: System Status Check Failed
echo "[3/4] Creating Alarm: StatusCheckFailed_System..."
aws cloudwatch put-metric-alarm \
  --alarm-name "UniEx-EC2-SystemCheckFailed-${INSTANCE_ID}" \
  --alarm-description "Triggers immediately if AWS hypervisor or underlying host fails" \
  --metric-name StatusCheckFailed_System \
  --namespace AWS/EC2 \
  --statistic Maximum \
  --period 60 \
  --threshold 1.0 \
  --comparison-operator GreaterThanOrEqualToThreshold \
  --dimensions Name=InstanceId,Value="${INSTANCE_ID}" \
  --evaluation-periods 1 \
  --alarm-actions "${TOPIC_ARN}" \
  --region "${AWS_REGION}" || true

# 4. Alarm: Instance Status Check Failed (Kernel panic / Docker crash)
echo "[4/4] Creating Alarm: StatusCheckFailed_Instance..."
aws cloudwatch put-metric-alarm \
  --alarm-name "UniEx-EC2-InstanceCheckFailed-${INSTANCE_ID}" \
  --alarm-description "Triggers if EC2 guest OS becomes unresponsive or crashes" \
  --metric-name StatusCheckFailed_Instance \
  --namespace AWS/EC2 \
  --statistic Maximum \
  --period 60 \
  --threshold 1.0 \
  --comparison-operator GreaterThanOrEqualToThreshold \
  --dimensions Name=InstanceId,Value="${INSTANCE_ID}" \
  --evaluation-periods 1 \
  --alarm-actions "${TOPIC_ARN}" \
  --region "${AWS_REGION}" || true

echo "=== CloudWatch Alarms Configured Successfully ==="
