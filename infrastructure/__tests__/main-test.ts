import "cdktn/lib/testing/adapters/jest"; // Load types for expect matchers
import { Testing } from "cdktn";
import { APP_PORT, HelloWorldStack, renderUserData } from "../hello-world-stack";

describe("HelloWorldStack", () => {
  const synth = () =>
    JSON.parse(Testing.synth(new HelloWorldStack(Testing.app(), "test")));

  it("pins both terraform-aws-modules", () => {
    const { module } = synth();

    expect(module.vpc).toMatchObject({
      source: "terraform-aws-modules/vpc/aws",
      version: "6.9.0",
      public_subnets: ["10.0.1.0/24"],
    });
    expect(module.instance).toMatchObject({
      source: "terraform-aws-modules/ec2-instance/aws",
      version: "6.4.1",
      instance_type: "t4g.micro",
      associate_public_ip_address: true,
    });
  });

  it("uses an arm64 AMI for the Graviton instance type", () => {
    expect(synth().module.instance.ami_ssm_parameter).toMatch(/arm64$/);
  });

  it("opens only the API port to the internet", () => {
    expect(synth().module.instance.security_group_ingress_rules).toEqual({
      api: expect.objectContaining({
        ip_protocol: "tcp",
        from_port: APP_PORT,
        to_port: APP_PORT,
        cidr_ipv4: "0.0.0.0/0",
      }),
    });
  });

  it("exposes the instance id, address and URL as outputs", () => {
    const { output } = synth();

    expect(Object.keys(output).sort()).toEqual([
      "instance_id",
      "public_dns",
      "public_ip",
      "url",
    ]);
    expect(output.url.value).toMatch(new RegExp(`:${APP_PORT}/$`));
  });

  it("renders user data with LF endings and no leftover placeholders", () => {
    const script = renderUserData();

    expect(script.startsWith("#!/bin/bash\n")).toBe(true);
    expect(script).not.toContain("\r");
    expect(script).not.toMatch(/__[A-Z_]+__/);
    expect(script).toContain(`APP_PORT="${APP_PORT}"`);
    expect(script).toContain("git clone");
  });

  it("escapes bash ${...} so Terraform does not interpolate the script", () => {
    const userData: string = synth().module.instance.user_data;

    expect(userData).toContain("$${APP_DIR}");
    expect(userData).not.toMatch(/(^|[^$])\$\{/);
    // Real newlines and quotes, not backslash escapes: Terraform's JSON syntax
    // would pass a literal "\n" straight through to the instance.
    expect(userData).not.toContain("\\n");
    expect(userData).not.toContain('\\"');
    expect(userData.replace(/\$\$\{/g, "${")).toBe(renderUserData());
  });
});
