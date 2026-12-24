import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isBlockedIp, pinnedLookup } from "../src/lib/ssrf.ts";

describe("isBlockedIp", () => {
  const blocked = [
    // IPv4 private / loopback / link-local / CGNAT / documentation / reserved
    "127.0.0.1", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1",
    "169.254.169.254", "0.0.0.0", "0.1.2.3", "100.64.0.1", "100.127.0.1",
    "198.18.0.1", "198.19.0.1", "192.0.0.1", "192.0.2.1", "198.51.100.1",
    "203.0.113.1", "224.0.0.1", "240.0.0.1", "255.255.255.255",
    // IPv6 loopback/ULA/link-local/multicast/documentation/Teredo
    "::1", "::", "fe80::1", "feb0::1", "fec0::1", "fc00::1", "fd00::1",
    "ff02::1", "2001:db8::1", "2001::1",
    // IPv4-embedding forms must be judged by the embedded IPv4
    "::ffff:7f00:1", "::ffff:127.0.0.1", "::ffff:a9fe:a9fe",
    "64:ff9b::a9fe:a9fe", "64:ff9b:1::1", "2002:7f00:1::1",
  ];
  const allowed = [
    "8.8.8.8", "1.1.1.1", "93.184.216.34",
    "172.32.0.1", "100.128.0.1", "198.20.0.1", // just outside blocked ranges
    "2606:4700:4700::1111", "2001:4860:4860::8888",
    "::ffff:808:808", // ::ffff:8.8.8.8
    "64:ff9b::808:808", // NAT64 embedding 8.8.8.8
  ];

  it("blocks private/reserved/loopback addresses", () => {
    for (const ip of blocked) assert.equal(isBlockedIp(ip), true, ip);
  });

  it("allows public addresses", () => {
    for (const ip of allowed) assert.equal(isBlockedIp(ip), false, ip);
  });
});

describe("pinnedLookup", () => {
  function callLookup(ip: string, options: unknown) {
    const lookup = pinnedLookup(ip);
    const calls: { err: unknown; address: unknown; family: unknown }[] = [];
    const cb = (err: unknown, address: unknown, family?: unknown) => {
      calls.push({ err, address, family });
    };
    lookup("example.com", options, cb as never);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].err, null);
    return calls[0];
  }

  it("classic form returns (address, family)", () => {
    const r = callLookup("172.67.73.174", {});
    assert.equal(r.address, "172.67.73.174");
    assert.equal(r.family, 4);
  });

  it("autoSelectFamily { all: true } form returns an array (ERR_INVALID_IP_ADDRESS regression)", () => {
    const r = callLookup("172.67.73.174", { all: true });
    assert.deepEqual(r.address, [{ address: "172.67.73.174", family: 4 }]);
  });

  it("two-argument form returns the classic result", () => {
    const lookup = pinnedLookup("203.0.113.9");
    let seen: unknown[] | null = null;
    (lookup as (h: string, c: (e: unknown, a: unknown, f?: unknown) => void) => void)(
      "example.com",
      (e, a, f) => {
        seen = [e, a, f];
      }
    );
    assert.deepEqual(seen, [null, "203.0.113.9", 4]);
  });

  it("reports family 6 for IPv6 pins", () => {
    const r = callLookup("2606:4700:20::ac43:49ae", { all: true });
    assert.deepEqual(r.address, [{ address: "2606:4700:20::ac43:49ae", family: 6 }]);
  });
});
