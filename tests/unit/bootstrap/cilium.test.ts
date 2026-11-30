import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readRepoFile } from "./helpers";

const values = () => parse(readRepoFile("bootstrap/cilium/values.yaml"));

describe("bootstrap/cilium/values.yaml", () => {
  it("NFR-14 the cilium values set an mtu at or below 1230", () => {
    const mtu = values().MTU;
    expect(typeof mtu).toBe("number");
    expect(mtu).toBeGreaterThan(0);
    expect(mtu).toBeLessThanOrEqual(1230);
  });

  it("NFR-13 the cilium values take pod CIDRs from the kubeadm config", () => {
    expect(values().ipam?.mode).toBe("kubernetes");
  });

  it("NFR-19 the cilium values use ads so Envoy drops endpoints that are gone", () => {
    const values = parse(readRepoFile("bootstrap/cilium/values.yaml"));
    expect(values.envoy.xdsMode).toBe("ads");
  });

  it("FR-17 the cilium values turn off Gateway Envoy access log forwarding cluster-wide", () => {
    expect(values().envoy?.log?.accessLogEnabled).toBe(false);
  });
});
