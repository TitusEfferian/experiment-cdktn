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
npm run setup      # exact install from package-lock.json; reads the token from .env, see below
npm run synth      # writes Terraform JSON to cdktf.out/
npm test           # jest unit tests in __tests__/
npx tsc --noEmit   # type check only
```

`cdktn-cli` is a devDependency, so the `cdktn` binary used by the npm scripts comes from
`infrastructure/node_modules/.bin`; no global install is needed. Other CLI commands run through
`npx`, for example `npx cdktn diff`. `npx cdktn deploy` and `npx cdktn destroy` change real
infrastructure.

`npm run build` and `npm run compile` emit `.js` and `.d.ts` files next to the sources. They are
ignored by `.gitignore`, as are `node_modules/`, `cdktf.out/` and local state files.

There is no `cdktn get` step and no generated bindings folder: the bindings for the two Terraform
modules ship compiled inside the shared package, and `terraformModules` in `cdktf.json` is empty.
The registry modules themselves are downloaded by `terraform init`, which `cdktn diff` and
`cdktn deploy` run. A `.gen/` folder left over from an older checkout is unused and can be deleted.

Always run npm commands for this project from inside `infrastructure/`; running them at the repo
root targets the root package instead.

### Installing the shared package

The stack is built on
[`@titusefferian/experiment-cdktn-package`](https://github.com/TitusEfferian/experiment-cdktn-package),
which is published to the GitHub Packages npm registry, not to npmjs.com. The committed `.npmrc`
in this folder points the `@titusefferian` scope at that registry and reads the token from an
environment variable:

```ini
@titusefferian:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

The token itself lives in `infrastructure/.env`, a git-ignored file that holds only
`NODE_AUTH_TOKEN`. The committed `.env.example` shows what goes in it. On a new clone, or on
another device:

```sh
cd infrastructure
cp .env.example .env       # PowerShell: Copy-Item .env.example .env
```

Open `.env` and replace the placeholder with a personal access token (classic) that has the
`read:packages` scope, so the file is the single line `NODE_AUTH_TOKEN=<your token>`. Save it as
UTF-8. Then install through the loader:

```sh
npm run setup                # exact install from package-lock.json
npm run deps                 # after changing package.json
npm run deps -- <package>    # add or update a dependency
```

These scripts, and `npm run upgrade` / `npm run upgrade:next`, call the loader `npm-env.mjs`:
`setup` is `node npm-env.mjs ci` and `deps` is `node npm-env.mjs install`. `npm run` itself needs
no token and no `node_modules`, so `npm run setup` works on a fresh clone. The loader can also be
called directly with any npm arguments, for example `node npm-env.mjs ci`.

npm does not read `.env` files; it only expands `${NODE_AUTH_TOKEN}` from the environment of its
own process, and it resolves registry credentials before any `preinstall` script runs.
`npm-env.mjs` closes that gap: it reads `NODE_AUTH_TOKEN` from the `.env` next to it, whatever the
current directory is, and runs `npm` with the arguments it was given, passing npm's exit code
through. It uses only Node built-ins, so it works before `node_modules` exists, and it behaves the
same in PowerShell, Git Bash and on Linux or macOS. It never prints the token. It stops with a
one-line error when `.env` is missing, when the value is empty or when it is still the placeholder
from `.env.example`.

- GitHub's npm registry requires a token even for public packages, and it does not support
  fine-grained tokens; without the token the install of the package fails with `401 Unauthorized`.
- Never commit the token. `.env` is ignored by the root `.gitignore`; `.env.example` and `.npmrc`
  are tracked, so `.env.example` keeps its placeholder and `.npmrc` keeps only the
  `${NODE_AUTH_TOKEN}` reference.
- Plain `npm ci` and `npm install` still work when `NODE_AUTH_TOKEN` is exported in the shell
  (`export NODE_AUTH_TOKEN=<your token>`, or `$env:NODE_AUTH_TOKEN = "<your token>"` in
  PowerShell). An exported variable wins over the file: the loader reads `.env` only when the
  variable is unset or empty, and then `.env` does not have to exist.
- Only installs need the token. `npm test`, `npm run synth`, `npx tsc --noEmit` and the other
  commands run without it.
- A project-level `_authToken` line overrides one in `~/.npmrc`, so a token stored there is not
  used for this folder; the `NODE_AUTH_TOKEN` environment variable, exported in the shell or set
  from `.env` by the loader, is the only source.

## What it defines

`hello-world-stack.ts` holds the single stack (id `infrastructure`); `main.ts` only instantiates it.
The stack declares the AWS provider and one `Ec2AppHost` from the
[shared package](https://github.com/TitusEfferian/experiment-cdktn-package), and passes it this
project's parameters: the name, the port and the first-boot script. It runs the root hello-world
API on one small, public EC2 instance. Experiment only: nothing here is private or hardened.

| Piece         | How                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Network       | `Ec2AppHost`: `terraform-aws-modules/vpc/aws` 6.9.0, VPC `10.0.0.0/16`, one AZ, one public subnet `10.0.1.0/24`, no NAT |
| Instance      | `Ec2AppHost`: `terraform-aws-modules/ec2-instance/aws` 6.4.1, `t4g.micro`, Amazon Linux 2023 arm64, public IP, standard CPU credits |
| Firewall      | `Ec2AppHost`: security group created by the instance module, TCP 3000 from `0.0.0.0/0`, all egress        |
| Debug access  | `Ec2AppHost`: IAM instance profile with `AmazonSSMManagedInstanceCore` (no SSH, no key pair)              |
| Outputs       | `Ec2AppHost`: `instance_id`, `public_ip`, `public_dns`, `url`                                             |
| Provisioning  | `buildUserDataScript` from the shared package: installs git, clones this repository, installs Node.js 24, runs the server as a systemd service |
| AWS provider  | declared in this stack; prebuilt `@cdktn/provider-aws` (a large npm package; nothing to generate)         |

AWS resources are named `hello-world`. The module versions, the network layout, the image and
the security group are defined in the shared package; change them there, not here.

Because the two modules now live inside a construct, their Terraform addresses carry the construct
id and a hash (`module.host_vpc_<hash>`, `module.host_instance_<hash>`); before the move to the
shared package they were `module.vpc` and `module.instance`. Terraform treats the new addresses as
new modules, so applying this version over a deployment made with the old addresses destroys and
recreates everything. The instance module `depends_on` the whole VPC module, so the instance cannot
boot before the internet gateway route exists, and the availability-zone lookup only returns zones
that need no opt-in.

### Constants

These live in `hello-world-stack.ts` and are passed to the shared package as parameters. There is
no script file and no placeholder left in this folder.

| Constant         | Value                                                   | Used for                                                    |
| ---------------- | ------------------------------------------------------- | ----------------------------------------------------------- |
| `APP_PORT`       | `3000`                                                  | security group rule, `PORT` in the systemd unit, `url` output |
| `REPO_URL`       | `https://github.com/TitusEfferian/experiment-cdktn.git` | the public repository the instance clones                   |
| `DEFAULT_REGION` | `ap-northeast-1`                                        | region when neither `AWS_REGION` nor `AWS_DEFAULT_REGION` is set |

### What the first boot does

The script is assembled at synth time by `renderUserData`: `buildUserDataScript` from the shared
package writes the common beginning and end, and this stack's one-line setup,
`dnf install -y nodejs24`, is inlined in the middle. cloud-init runs the result once, as root; its
output goes to `/var/log/cloud-init-output.log`:

1. `dnf install -y git`.
2. Clones the default branch of the public repository to `/opt/app`, so the instance runs whatever
   is on `main` at that moment.
3. `chown -R ec2-user:ec2-user /opt/app`.
4. The Node.js setup: `dnf install -y nodejs24`. Amazon Linux 2023 ships Node.js as namespaced
   packages; `nodejs24` installs the binary as `/usr/bin/node-24`. The app has no dependencies and
   no lockfile, so there is nothing to `npm install`.
5. Writes and starts `hello-world.service`: `/usr/bin/node-24 server.js` in `/opt/app`, as
   `ec2-user`, with `NODE_ENV=production` and `PORT=3000`, restarted on failure.
6. Polls `http://localhost:3000/` for up to a minute and exits non-zero, with the service status
   and journal in the log, if the server does not answer.

The setup is a single line, so it is a string in `hello-world-stack.ts` and not a separate file.
It is inlined, not run in a subshell, and it can use the `APP_PORT`, `REPO_URL` and `APP_DIR`
variables set above it.

The instance uses standard CPU credits, the package default. Nothing is compiled on first boot, so
the instance does not need to burst.

Three details exist for real reasons and should stay. All three now live in the shared package:

- `Ec2AppHost` turns `${` into `$${` and `%{` into `%%{` in `userData` so Terraform passes the bash
  script through unchanged. The stack must hand it the raw script: escaping it here as well would
  double the `$` and corrupt the script. `Fn.rawString` is not usable for a module input: it also
  backslash-escapes newlines and quotes, and Terraform's JSON syntax would keep those backslashes.
- `buildUserDataScript` and `Ec2AppHost` force LF line endings. A CRLF shebang makes cloud-init
  fail to run the script.
- The instance module defaults to an x86_64 image; the package's default `amiSsmParameter` selects
  the arm64 image that the Graviton `t4g` family needs.

## Deploy

Nothing is deployed automatically; there is no CI. Run these yourself, from `infrastructure/`.

Prerequisites:

- Working AWS credentials in the shell (`aws sts get-caller-identity` must succeed) that may create
  VPC, EC2, security group and IAM role/instance profile resources.
- A region. The stack uses `AWS_REGION`, then `AWS_DEFAULT_REGION`, then falls back to
  `ap-northeast-1`. The region in `~/.aws/config` is not read, so set the variable to deploy elsewhere.

```sh
cd infrastructure
npm run setup                        # exact install from package-lock.json; reads the token from .env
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
sudo tail -n 100 /var/log/cloud-init-output.log   # output of the first-boot script, including its smoke check
sudo journalctl -u hello-world -e                 # application logs
systemctl status hello-world
curl -i http://localhost:3000/
```

### Updating the running server

User data runs on first boot only. Two ways to pick up new commits from `main`:

- Replace the instance: `npx cdktn destroy infrastructure` and `npx cdktn deploy infrastructure`.
  Changing the setup line, any of the constants above or the version of the shared package (when
  its part of the script changed) also replaces it on the next deploy
  (`user_data_replace_on_change`).
- Update in place, in a Session Manager shell:

  ```sh
  sudo -u ec2-user git -C /opt/app pull
  sudo systemctl restart hello-world
  ```

  The pull runs as `ec2-user` because `/opt/app` belongs to that user; git refuses to work in a
  repository owned by someone else.

### Caveats

- Port 3000 is open to the whole internet over plain HTTP.
- The public IP is not an Elastic IP: it changes whenever the instance is stopped and started, and
  the `url` output is stale until the next `npx cdktn deploy`.
- The AMI is resolved from the "latest Amazon Linux 2023" SSM parameter. After AWS publishes a new
  AMI release, a later plan can propose replacing the instance. That is harmless here (it boots
  from scratch again), but read the plan before approving.
- The first boot depends on the Amazon Linux package repositories and `github.com` being reachable
  from the instance.
- Rough cost if left running: about $10-12 per month (instance, 8 GiB root volume and the public
  IPv4 address charge). Destroy the stack when you are done.
