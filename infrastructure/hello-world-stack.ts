import * as fs from "fs";
import * as path from "path";
import { Construct } from "constructs";
import { Fn, TerraformOutput, TerraformStack, Token } from "cdktn";
import { AwsProvider } from "@cdktn/provider-aws/lib/provider";
import { DataAwsAvailabilityZones } from "@cdktn/provider-aws/lib/data-aws-availability-zones";
import { Vpc } from "./.gen/modules/terraform-aws-modules/aws/vpc";
import { Ec2Instance } from "./.gen/modules/terraform-aws-modules/aws/ec2-instance";

/** Port the API listens on: used for the security group rule and the systemd unit. */
export const APP_PORT = 3000;

/** Public repository the instance clones on first boot. */
export const REPO_URL = "https://github.com/TitusEfferian/experiment-cdktn.git";

/** Region used when neither AWS_REGION nor AWS_DEFAULT_REGION is set. */
export const DEFAULT_REGION = "ap-northeast-1";

const NAME = "hello-world";

/**
 * Escapes Terraform template sequences so the text reaches the instance
 * unchanged: `${` becomes `$${` and `%{` becomes `%%{`.
 *
 * `Fn.rawString` is not usable here: for a top-level module input it also
 * backslash-escapes newlines and quotes, and Terraform's JSON syntax keeps
 * those backslashes literally, which would corrupt the script.
 */
export function escapeTerraformTemplate(text: string): string {
  // Replacer functions: in a replacement string "$$" would collapse to "$".
  return text.replace(/\$\{/g, () => "$${").replace(/%\{/g, () => "%%{");
}

/** Reads user-data.sh, forces LF line endings and fills in the placeholders. */
export function renderUserData(): string {
  return fs
    .readFileSync(path.join(__dirname, "user-data.sh"), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/__APP_PORT__/g, String(APP_PORT))
    .replace(/__REPO_URL__/g, REPO_URL);
}

/**
 * One small public EC2 instance that clones the repository and runs the
 * hello-world API. Experiment only: everything lives in a public subnet.
 */
export class HelloWorldStack extends TerraformStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    new AwsProvider(this, "aws", {
      region:
        process.env.AWS_REGION ??
        process.env.AWS_DEFAULT_REGION ??
        DEFAULT_REGION,
    });

    const azs = new DataAwsAvailabilityZones(this, "azs", {
      state: "available",
    });

    // One AZ, one public subnet, no NAT gateway.
    const vpc = new Vpc(this, "vpc", {
      name: NAME,
      cidr: "10.0.0.0/16",
      azs: [Fn.element(azs.names, 0)],
      publicSubnets: ["10.0.1.0/24"],
      mapPublicIpOnLaunch: true,
      enableDnsHostnames: true,
      enableDnsSupport: true,
    });

    const instance = new Ec2Instance(this, "instance", {
      name: NAME,
      instanceType: "t4g.micro",
      // The module defaults to the x86_64 image; t4g (Graviton) needs arm64.
      amiSsmParameter:
        "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64",
      subnetId: Fn.element(Token.asList(vpc.publicSubnetsOutput), 0),
      associatePublicIpAddress: true,
      cpuCredits: "standard",

      // Escaped so Terraform does not interpolate the script's bash ${...}.
      userData: escapeTerraformTemplate(renderUserData()),
      userDataReplaceOnChange: true,

      // The module creates the security group. Only the API port is open:
      // no SSH and no key pair. Egress keeps the module default (allow all).
      securityGroupVpcId: vpc.vpcIdOutput,
      securityGroupIngressRules: {
        api: {
          description: "Hello World API from anywhere",
          ip_protocol: "tcp",
          from_port: APP_PORT,
          to_port: APP_PORT,
          cidr_ipv4: "0.0.0.0/0",
        },
      },

      // Shell access for debugging goes through SSM Session Manager.
      createIamInstanceProfile: true,
      iamRolePolicies: {
        SSM: "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore",
      },
    });

    new TerraformOutput(this, "instance_id", {
      value: instance.idOutput,
      description: "EC2 instance ID (use it with `aws ssm start-session`)",
    });
    new TerraformOutput(this, "public_ip", {
      value: instance.publicIpOutput,
      description: "Public IPv4 address (changes when the instance is stopped and started)",
    });
    new TerraformOutput(this, "public_dns", {
      value: instance.publicDnsOutput,
      description: "Public DNS name of the instance",
    });
    new TerraformOutput(this, "url", {
      value: `http://${instance.publicIpOutput}:${APP_PORT}/`,
      description: "URL of the hello-world API",
    });
  }
}
