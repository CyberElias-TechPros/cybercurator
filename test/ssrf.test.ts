import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isBlockedIp } from "../src/lib/ssrf.ts";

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
