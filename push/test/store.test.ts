// Which push addresses the server will post to, and a device's name.
import assert from "node:assert/strict";
import { it } from "node:test";
import { deviceLabel, isComputer } from "../device.ts";
import { deviceId, knownService } from "../store.ts";

it("posts only to the browsers' push services, over HTTPS", () => {
	assert.ok(knownService("https://fcm.googleapis.com/fcm/send/abc"));
	assert.ok(knownService("https://jmt17.google.com/fcm/send/abc"));
	assert.ok(knownService("https://updates.push.services.mozilla.com/wpush/v2/abc"));
	assert.ok(knownService("https://web.push.apple.com/abc"));
	for (const other of [
		"http://fcm.googleapis.com/x",
		"https://fcm.googleapis.com:8443/x",
		"https://fcm.googleapis.com.evil.test/x",
		"https://other.google.com/x",
		"https://127.0.0.1/x",
		"https://evilpush.apple.com.test/x",
		"not a url",
	])
		assert.equal(knownService(other), false, other);
});

it("names a device by the hash of its address", () => {
	assert.equal(deviceId("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
	assert.equal(deviceLabel("Mozilla/5.0 (Linux; Android 16; Pixel) Chrome/140 Mobile Safari/537.36"), "Android phone");
	assert.equal(isComputer("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/156 Safari/537.36", 0), true);
	// An iPad says it is a Mac, but has a touch screen.
	assert.equal(isComputer("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/19 Safari/605", 5), false);
	assert.equal(isComputer("Mozilla/5.0 (Linux; Android 16; Pixel) Chrome/140 Mobile Safari/537.36", 5), false);
});
