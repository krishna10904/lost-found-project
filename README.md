# Campus Lost & Found Portal - AWS Capstone

Stack: HTML/JS frontend + Node.js (Express) backend + MySQL (RDS)

## AWS services (7 + 1 bonus)
EC2, S3, IAM, EBS, VPC, ELB (ALB), Auto Scaling  (+ RDS MySQL as database)

## Architecture
User -> ALB (public subnets, 2 AZ) -> EC2 instances in Auto Scaling Group (port 3000)
EC2 -> S3 (images, via IAM Role) and EC2 -> RDS MySQL (private subnets)

## Step by step

### 0. Account + safety
1. aws.amazon.com par new account banao (region: Asia Pacific Mumbai, ap-south-1).
2. Billing -> Budgets -> $5 ka budget + email alert lagao.
3. Free tier credits page dekho: kitne credits bache hain.

### 1. VPC
VPC -> Create VPC -> "VPC and more":
- Name: lostfound, CIDR 10.0.0.0/16
- 2 AZ, 2 public subnets, 2 private subnets
- NAT gateways: NONE (paisa lagta hai)
- S3 Gateway endpoint: Yes

### 2. Security Groups (VPC -> Security groups)
- alb-sg: inbound HTTP 80 from 0.0.0.0/0
- ec2-sg: inbound TCP 3000 from alb-sg; SSH 22 from My IP (optional)
- rds-sg: inbound MySQL 3306 from ec2-sg

### 3. S3
1. Bucket banao (unique naam, e.g. lostfound-<tumhara-naam>-2026), Block ALL public access = ON.
2. `app/lostfound-app.zip` upload karo (key: app/lostfound-app.zip).
Images apne aap `uploads/` folder mein jayengi.

### 4. IAM Role
1. IAM -> Policies -> Create policy -> JSON tab -> iam-policy.json paste (YOUR_BUCKET badlo). Naam: LostFoundS3Access.
2. IAM -> Roles -> Create role -> AWS service -> EC2 -> policy attach karo. Naam: LostFoundEC2Role.

### 5. RDS MySQL
1. RDS -> Create database -> MySQL -> Free tier / Dev-test template.
2. db.t3.micro, Single-AZ (Multi-AZ OFF), 20 GB gp3.
3. Master user: admin, password: set karo.
4. VPC: lostfound, Public access: NO, Security group: rds-sg.
5. Additional configuration -> Initial database name: lostfound.
6. Ban jaye to Endpoint copy karo.

### 6. Launch Template (EC2 + EBS)
1. EC2 -> Launch templates -> Create.
2. AMI: Amazon Linux 2023, Type: t3.micro.
3. Security group: ec2-sg. Storage: 8 GB gp3 (ye EBS volume hai).
4. Advanced -> IAM instance profile: LostFoundEC2Role.
5. Advanced -> User data: user-data.sh paste (YOUR_* values badlo).

### 7. Target Group + Load Balancer (ELB)
1. Target groups -> Instances, HTTP, port 3000, VPC lostfound, health check path: /health. (Abhi koi instance register mat karo.)
2. Load Balancers -> Create Application Load Balancer -> Internet-facing, 2 public subnets, sg: alb-sg, listener HTTP:80 -> target group.

### 8. Auto Scaling Group
1. EC2 -> Auto Scaling Groups -> Create, Launch template select karo.
2. Subnets: dono PUBLIC subnets (EC2 ko public IP chahiye packages/S3 ke liye, NAT nahi hai).
3. Attach to existing load balancer -> target group. Health checks: ELB ON.
4. Min 1, Desired 2, Max 3. Scaling policy: Target tracking, CPU 50%.

### 9. Test
- ALB DNS name browser mein kholo. Item post karo, image upload karo.
- Refresh karke footer mein "Served by" badalta dikhao (load balancing proof).
- Ek instance terminate karo -> ASG naya bana dega (self-healing demo).
- CPU load demo: instance par `sudo dnf install -y stress-ng && stress-ng --cpu 2 --timeout 300s`.

### 10. Cleanup (zaruri!)
Demo ke baad: ASG delete -> ALB delete -> Target group delete -> RDS delete -> S3 empty+delete.
ALB aur RDS ghante ke hisaab se credits khaate hain, isliye band karna mat bhulo.

## Local testing
cd app && cp .env.example .env && npm install && npm start
(Local mein MySQL aur AWS credentials chahiye.)

## Troubleshooting
- Target "unhealthy": ec2-sg mein alb-sg se 3000 allow hai? `sudo journalctl -u lostfound` dekho.
- DB error: rds-sg mein ec2-sg se 3306 allow hai? DB_HOST sahi hai?
- Image upload fail: IAM role attach hai? Policy mein bucket naam sahi hai?
"# lost-found-project" 
