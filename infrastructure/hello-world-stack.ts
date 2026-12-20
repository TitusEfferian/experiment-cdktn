import { Construct } from "constructs";
import { TerraformStack } from "cdktn";
import { AwsProvider } from "@cdktn/provider-aws/lib/provider";
import {
  APP_DIR,
  Ec2AppHost,
  buildUserDataScript,
} from "@titusefferian/experiment-cdktn-package";

export const APP_PORT = 3000;

export const REPO_URL = "https://github.com/TitusEfferian/experiment-cdktn.git";

export const DEFAULT_REGION = "ap-northeast-1";

const NAME = "hello-world";

export function renderUserData(): string {
  return buildUserDataScript({
    repoUrl: REPO_URL,
    appPort: APP_PORT,
    description: "Hello World Node.js API",
    setup: "dnf install -y nodejs24",
    workingDirectory: APP_DIR,
    execStart: "/usr/bin/node-24 server.js",
    environment: { NODE_ENV: "production" },
  });
}

export class HelloWorldStack extends TerraformStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    new AwsProvider(this, "aws", {
      region:
        process.env.AWS_REGION ??
        process.env.AWS_DEFAULT_REGION ??
        DEFAULT_REGION,
    });

    new Ec2AppHost(this, "host", {
      name: NAME,
      appPort: APP_PORT,
      userData: renderUserData(),
    });
  }
}
