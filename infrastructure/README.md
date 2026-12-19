# infrastructure

A [CDK Terrain](https://cdktn.io) (CDKTN) TypeScript project, scaffolded with
`cdktn init --template=typescript` (cdktn-cli 0.25.2, local state, target `terraform`).

## Repository layout: two independent packages

This repository holds two npm packages that know nothing about each other. There are no
workspaces; each folder has its own `package.json`, and installs in one never touch the other.

| Folder            | Package            | Module system         | Dependencies / lockfile                    |
| ----------------- | ------------------ | --------------------- | ------------------------------------------ |
| `/` (repo root)   | `experiment-cdktn` | ES modules            | none (no lockfile, no `node_modules`)      |
| `infrastructure/` | `infrastructure`   | CommonJS (TypeScript) | own `package-lock.json` and `node_modules` |

Node scopes a package by its nearest `package.json`, so the root's `"type": "module"` does not
apply in here, and modules are resolved from `infrastructure/node_modules` first.

## Root application

```sh
npm install   # nothing to install today; the root has no dependencies
npm start     # node server.js -> http://localhost:3000
```

## Infrastructure (this folder)

Requires Node.js >= 22 and the Terraform CLI (>= 1.5.7) on `PATH`.

```sh
cd infrastructure
npm install        # or `npm ci` for an exact install from package-lock.json
npm run synth      # writes Terraform JSON to cdktf.out/
npm test           # jest unit tests in __tests__/
npx tsc --noEmit   # type check only
npm run get        # generate the module bindings into .gen/ (needed before synth, tsc and tests)
```

`cdktn-cli` is a devDependency, so the `cdktn` binary used by the npm scripts comes from
`infrastructure/node_modules/.bin`; no global install is needed. Other CLI commands run through
`npx`, for example `npx cdktn diff`. `npx cdktn deploy` and `npx cdktn destroy` change real
infrastructure.

`npm run build` and `npm run compile` emit `.js` and `.d.ts` files next to the sources. They are
ignored by `.gitignore`, as are `node_modules/`, `cdktf.out/`, `.gen/` and local state files.

Always run npm commands for this project from inside `infrastructure/`; running them at the repo
root targets the root package instead.

## What it defines

`hello-world-stack.ts` holds the single stack (id `infrastructure`); `main.ts` only instantiates it.
It runs the root hello-world API on one small, public EC2 instance. Experiment only: nothing here
is private or hardened.

| Piece         | How                                                                                           |
| ------------- | --------------------------------------------------------------------------------------------- |
| Network       | `terraform-aws-modules/vpc/aws` 6.9.0: VPC `10.0.0.0/16`, one AZ, one public subnet, no NAT    |
| Instance      | `terraform-aws-modules/ec2-instance/aws` 6.4.1: `t4g.micro`, Amazon Linux 2023 arm64, public IP |
| Firewall      | Security group created by the instance module: TCP 3000 from `0.0.0.0/0`, all egress           |
| Debug access  | IAM instance profile with `AmazonSSMManagedInstanceCore` (no SSH, no key pair)                 |
| Provisioning  | `user-data.sh`: installs git and Node.js 24, clones this repository, runs a systemd service    |
| AWS provider  | prebuilt `@cdktn/provider-aws` (a large npm package; nothing to generate)                      |

The port (`APP_PORT`) and repository URL (`REPO_URL`) are constants in `hello-world-stack.ts` and
are substituted into `user-data.sh` at synth time. The instance clones the default branch of the
public repository on first boot, so it runs whatever is on `main` at that moment.

## Deploy

Nothing is deployed automatically; there is no CI. Run these yourself, from `infrastructure/`.

Prerequisites:

- Working AWS credentials in the shell (`aws sts get-caller-identity` must succeed) that may create
  VPC, EC2, security group and IAM role/instance profile resources.
- A region. The stack uses `AWS_REGION`, then `AWS_DEFAULT_REGION`, then falls back to
  `ap-northeast-1`. The region in `~/.aws/config` is not read, so set the variable to deploy elsewhere.

```sh
cd infrastructure
npm ci                               # exact install from package-lock.json
npx cdktn get                        # generate module bindings into .gen/
npx cdktn diff infrastructure        # plan; creates nothing
npx cdktn deploy infrastructure      # asks for approval, then creates the resources
```

`npm run diff`, `npm run deploy` and `npm run destroy` are shortcuts for the same commands.

When the deploy finishes it prints the outputs `instance_id`, `public_ip`, `public_dns` and `url`.
Open `url` (`http://<public ip>:3000/`); it answers `Hello, World!`. The first boot needs a couple
of minutes to install packages and start the service, so retry if the connection is refused at first.

```sh
curl http://<public ip>:3000/
```

Tear everything down when you are done:

```sh
npx cdktn destroy infrastructure
```

State is local: `terraform.infrastructure.tfstate` in this folder (gitignored). Keep that file
until you have destroyed the stack; without it Terraform no longer knows what it created.

### Debugging the instance

There is no SSH. Use Session Manager (needs the
[Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)
for the AWS CLI), or "Connect > Session Manager" in the EC2 console:

```sh
aws ssm start-session --target <instance_id>
```

On the instance:

```sh
sudo tail -n 100 /var/log/cloud-init-output.log   # output of user-data.sh, including its smoke check
sudo journalctl -u hello-world -e                 # application logs
systemctl status hello-world
curl -i http://localhost:3000/
```

### Caveats

- The public IP is not an Elastic IP: it changes whenever the instance is stopped and started, and
  the `url` output is stale until the next `npx cdktn deploy`.
- The AMI is resolved from the "latest Amazon Linux 2023" SSM parameter. After AWS publishes a new
  AMI release, a later plan can propose replacing the instance. That is harmless here (it boots
  from scratch again), but read the plan before approving.
- User data runs on first boot only. Changing `user-data.sh`, the port or the repository URL
  replaces the instance (`user_data_replace_on_change`). To pick up new commits from `main`
  without replacing it, run `git -C /opt/app pull` and `sudo systemctl restart hello-world` in a
  Session Manager shell, or destroy and deploy again.
- Rough cost if left running: about $10-12 per month (instance, 8 GiB root volume and the public
  IPv4 address charge). Destroy the stack when you are done.
- Port 3000 is open to the whole internet over plain HTTP.
