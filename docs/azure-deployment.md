# Deploy AntraAI on Azure, with portable data

Use the Docker Compose stack on an Ubuntu x64 VM. Azure supplies compute, networking and the data disk. AntraAI uses standard PostgreSQL and filesystem object keys; migration to another Docker-capable Linux VM uses the same images and a verified data restore. Azure provisioning is performed by you, not by the application.

```mermaid
flowchart LR
  Browser -->|HTTPS| Proxy
  subgraph Portable_Docker_host
    Proxy[Caddy] --> Web[Web and API]
    Web --> DB[(PostgreSQL)]
    Worker[Teaching worker] --> DB
    Web --> Files[(Durable objects)]
    Worker --> Files
    Renderer[Optional video renderer] --> DB
    Renderer --> Files
  end
  DB --> Backup[Encrypted off-host backup]
  Files --> Backup
```

## 1. Check the student subscription and budget

In Azure Portal, verify remaining credit, offer expiry, region availability and vCPU quota. The subscription overview screenshot alone does not show these. Estimate the selected VM, OS/data disks, public IPv4, backup storage and outbound traffic together. The example target is approximately 2 vCPU/4 GB RAM for a small pilot; availability and measured memory use decide the actual SKU. Video rendering should run separately or on demand.

Create a project resource group and budget alerts before the VM. Azure budget alerts do not stop spending. Deallocating a VM stops compute billing; disks and other resources may remain billable. Keep backups outside the subscription before credit expires.

## 2. Create the VM and retained data disk

The portal route is sufficient:

- Create an Ubuntu Server 24.04 LTS **x64** VM, SSH-key authentication, with the chosen size and region.
- Permit TCP 80 and 443 publicly. Restrict TCP 22 to your public IP. Do not open 3000 or 5432.
- Attach a new managed **data disk**, initially around 32 GB according to your media needs. Disable **Delete with VM** for this disk. Do not put durable data on the temporary/resource disk.
- Configure the public IP's DNS name label. You can use the resulting `name.region.cloudapp.azure.com` hostname without buying a domain. Alternatively point your own domain's A record to the public IP.

An optional repeatable infrastructure template is provided in `deploy/azure/main.bicep`. It creates the network, restricted SSH rule, public DNS/IP, VM and retained data disk. On your computer with Azure CLI, select your subscription first, then preview the deployment with `az deployment group what-if`. Supply `vmSize`, `sshPublicKey` and `adminCidr` explicitly. The template does not format disks or install the application. Its compiled template is validated locally; actual Azure quota, policy and SKU allocation must be checked in your subscription.

Example, after replacing the placeholders:

```bash
az login
az account set --subscription YOUR_SUBSCRIPTION_ID
az group create --name antraai-pilot --location YOUR_REGION
az deployment group what-if --resource-group antraai-pilot \
  --template-file deploy/azure/main.bicep \
  --parameters vmSize=YOUR_VM_SIZE sshPublicKey=@$HOME/.ssh/id_ed25519.pub adminCidr=YOUR_PUBLIC_IP/32
# Review the preview, then run the same command with "create" instead of "what-if".
```

Retaining a disk on VM deletion does not protect it from deleting the whole resource group or losing subscription access. The encrypted independent backup is the recovery mechanism.

## 3. Prepare the host and mount the disk

SSH into the VM. Install Docker Engine and the Compose plugin using [Docker's Ubuntu instructions](https://docs.docker.com/engine/install/ubuntu/). Install Git, Python, age and filesystem tools:

```bash
sudo apt-get update
sudo apt-get install -y git python3 age util-linux
sudo systemctl enable --now docker
sudo docker compose version
lsblk -o NAME,SIZE,FSTYPE,MOUNTPOINTS,MODEL,SERIAL
```

Identify the newly attached **empty data disk** using Azure's disk/LUN information and `lsblk`. Format only that empty disk. Do not guess a device name or format the OS disk. See [Azure's data disk guide](https://learn.microsoft.com/en-us/azure/virtual-machines/linux/attach-disk-portal).

The mount point for this deployment is `/srv/antraai`. Use the filesystem UUID in `/etc/fstab`, mount it there, then verify:

```bash
findmnt /srv/antraai
mountpoint /srv/antraai
```

Configure systemd's Docker service to wait for this mount at boot, so Docker restart policies cannot start the database before the data disk is mounted:

```bash
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo tee /etc/systemd/system/docker.service.d/antraai-mount.conf >/dev/null <<'UNIT'
[Unit]
RequiresMountsFor=/srv/antraai
UNIT
sudo systemctl daemon-reload
```

Do not use the test-only `ANTRAAI_ALLOW_DIRECTORY_DATA` override on Azure. The deployment script deliberately refuses an absent data-disk mount. There is also a container-side marker check.

## 4. Get the release and configure private settings

```bash
git clone --branch main --single-branch https://github.com/TheManavGohil/AntraAI.git
cd AntraAI
cp deploy/production.env.example deploy/production.env
chmod 600 deploy/production.env
nano deploy/production.env
```

Set:

- `APP_HOST` to your hostname, without a scheme or path.
- `APP_ORIGIN` to `https://YOUR_HOSTNAME`, without a trailing slash.
- `DATA_ROOT=/srv/antraai`.
- Your server-side Gemini key/model settings, or OpenAI provider settings.
- `AUTH_MODE=invite-password` to use the pilot login without SMTP.

Leave the blank authentication/database secrets for the initializer to generate:

```bash
sudo ./deploy/init-host.sh
```

It creates data directories and generates missing secrets without replacing existing ones. Keep the private environment file available in your password manager or another secure location. Do not put it in Git or the container image. Generated PostgreSQL passwords are URL-safe; retain that format because the Compose connection URL uses the value directly.

For the first deployment you may build locally:

```bash
sudo ./deploy/antra.sh build
```

Alternatively use the GitHub image publisher. The manual workflow must exist on the repository’s default branch, so set `main` as default in repository settings first if you choose this route; this keeps the other branch contents intact. Then run **Actions → Publish container images → Run workflow**. The local build route does not require a default-branch change. See [GitHub’s manual workflow requirements](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow). Copy the emitted web image digest, set `ANTRAAI_IMAGE=ghcr.io/themanavgohil/antraai@sha256:...`, and run `sudo ./deploy/antra.sh pull`. Grant the VM read-only package access if the package is private; make package visibility a deliberate choice. The renderer is a separate image. Pin release digests rather than using a mutable latest tag.

## 5. Choose existing learning data or a fresh pilot

### Preserve current local accounts and learning history

On the development computer, create a new private export:

```bash
npm run data:export -- data/backups/azure-transfer
```

For the final cutover, stop accepting local writes first so no new notes or progress are left behind. The export uses SQLite's consistent backup API. Transfer the export directory to the VM using SCP/SFTP or another encrypted channel; it contains student records and local textbook files. The database and object export are not a cross-store transaction while the source app is still writing.

On the VM, before starting web/worker containers:

```bash
sudo ./deploy/antra.sh import-local /absolute/path/to/azure-transfer
```

This requires empty destination object storage and an empty student database. It copies durable content, runs migrations, imports records with stable IDs, checks row contents and validates pinned source files/media. Old sessions and outstanding OTPs are invalidated. Existing accounts need an invitation linked to their existing user ID. Keep the source unchanged until this deployment is accepted.

An interrupted/failed initial import should be investigated before retrying; the script refuses to overwrite nonempty storage. Restore/recreate an explicitly disposable pilot target rather than deleting a populated database automatically.

### Start with new accounts

```bash
sudo ./deploy/antra.sh provision
```

This downloads official textbooks and builds their reviewed chapter indexes on the persistent disk. Textbooks are not in the container image or Git. Restore any reviewed external teaching images separately using `curriculum/visual-assets.json` provenance; the local-data transfer route already preserves them.

## 6. Start AntraAI and invite a student

```bash
sudo ./deploy/antra.sh up
sudo ./deploy/antra.sh status
sudo ./deploy/antra.sh logs web
sudo ./deploy/antra.sh logs worker
```

Open `https://YOUR_HOSTNAME`. Caddy obtains/manages HTTPS; DNS and inbound ports 80/443 must be correct. Check `/api/health` and `/api/ready`. Readiness requires PostgreSQL and at least one indexed textbook.

Create a new pilot account:

```bash
sudo ./deploy/antra.sh invite --username=student.one --name="Student One"
```

Share the printed single-use invitation URL privately. The learner chooses a password; subsequent sign-ins use their username/password. No mail configuration is required.

For an existing account, obtain its ID through your private database administration session and pass it explicitly:

```bash
sudo ./deploy/antra.sh invite --username=student.one --user-id=EXISTING_USER_ID
```

The same command resets an existing password when the username matches. It revokes that student's sessions when the reset is redeemed. Supplying an email alone cannot claim an existing account. Invitations expire after 24 hours by default; `--hours=2` sets a shorter window.

Test two separate students, saved notes/progress, source PDFs, typed questions, audio and microphone permissions. Real AI use still depends on valid provider access and quotas.

## 7. Back up before depending on the VM

On a trusted computer, generate an age identity:

```bash
age-keygen -o antraai-recovery.agekey
age-keygen -y antraai-recovery.agekey
```

Store the private `.agekey` securely outside the VM/subscription. Put only its public recipient in `BACKUP_RECIPIENT` in the VM's private environment file.

```bash
sudo ./deploy/antra.sh backup /secure/backup-directory/antraai-YYYY-MM-DD.age
```

The backup pauses the web and workers briefly, makes a consistent PostgreSQL dump and object checksum inventory, encrypts the bundle, then restarts previously running services. Students will have a short interruption. Copy the `.age` file to independent storage. A backup sitting on the same VM/data disk is not sufficient.

A daily systemd timer is included. Set `BACKUP_DIR` and the public `BACKUP_RECIPIENT` in your private deployment environment, then create `/etc/antraai/backup.env` containing the absolute repository and environment paths:

```dotenv
ANTRAAI_REPO=/home/antraadmin/AntraAI
ANTRAAI_ENV_FILE=/home/antraadmin/AntraAI/deploy/production.env
```

Install and test it from the repository:

```bash
sudo mkdir -p /etc/antraai
# Create/edit /etc/antraai/backup.env with the paths above.
sudo chmod 600 /etc/antraai/backup.env
sudo cp deploy/antraai-backup.service deploy/antraai-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start antraai-backup.service
sudo systemctl enable --now antraai-backup.timer
sudo systemctl list-timers antraai-backup.timer
sudo journalctl -u antraai-backup.service --no-pager -n 30
```

The timer runs around 02:30 UTC daily. Adapt the paths/mount dependency if you chose different locations. Separately arrange transfer to independent storage and a retention policy; the timer alone leaves backups on the VM. Monitor command failures and free disk space. Initial target: at most one day of data loss between successful backups. Large media collections require more disk space and longer backup windows. Database continuous archiving and incremental object backups are later upgrades.

## 8. Restore or migrate to another cloud

Provision an x64 Linux Docker host and data disk at the new provider. Clone the same release and set its environment/hostname/secrets. Initialize the new data root, and pull the same image digest (or use `docker save`/`docker load` if necessary). The destination database and object storage must be empty.

Transfer the encrypted backup and recovery key securely, then:

```bash
sudo ./deploy/antra.sh restore /private/antraai-backup.age /private/antraai-recovery.agekey
sudo ./deploy/antra.sh up
```

Restore verifies archive entries/checksums and imports the database transactionally before auditing pinned data. It does not copy Azure disk images or raw PostgreSQL data directories. Use the same PostgreSQL major version for this release; upgrades need their own tested procedure.

Before the final export, pause source writes/workers. Validate login, notes, progress, PDFs, recorded video seeking and job recovery at the destination, then switch DNS/public-origin configuration. Keep the source read-only until acceptance. After the destination accepts new writes, reverting DNS to the old database would lose those writes; rollback then requires reconciliation or reverse migration.

## Releases, video authoring and limitations

- Update source/images, take a backup, stop the application, then run `up` to apply migrations and start the release. Schema rollback is not automatic. Keep the previous image digest and test database compatibility.
- To author a video on a suitable host, build/pull the renderer image and run the existing chapter preparation command in that image. `docker compose --env-file deploy/production.env --profile render build renderer` builds it locally. The `render` profile's worker processes media jobs separately; it is not started by normal `up`.
- Daily operation needs monitoring, disk space checks, security updates and off-host backups. One VM is a cost-conscious pilot, not a high-availability deployment.
- Current storage is the portable filesystem adapter. Azure Blob/S3/GCS adapters are future work, not a required step for moving between VMs.
- Linux/amd64 is the initially tested container platform. ARM images need their own Chromium/FFmpeg verification.
- Budget/SKU allocation, public DNS/TLS and a real Azure reboot remain checks on your Azure VM. Local verification uses isolated Compose deployments on one Docker engine; it does not claim a completed cloud deployment.

Sources: [Azure student offer](https://azure.microsoft.com/en-us/free/students), [Azure budgets](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets), [VM billing states](https://learn.microsoft.com/en-us/azure/virtual-machines/states-billing), [disk deletion policy](https://learn.microsoft.com/en-us/azure/virtual-machines/delete), [Compose production](https://docs.docker.com/compose/how-tos/production/).

Pilot passwords use Node’s scrypt implementation with per-password salts and the 32 MiB / N=32768, r=8, p=3 profile listed in the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Password hashes are versioned for recovery compatibility.
