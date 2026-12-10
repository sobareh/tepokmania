import { randomBytes, scryptSync } from "node:crypto";

if (!process.stdin.isTTY || !process.stdin.setRawMode) throw new Error("Run this command in an interactive terminal.");
process.stdout.write("Masukkan PIN admin empat angka (tersembunyi), lalu tekan Enter.\n");
process.stdin.setRawMode(true);
process.stdin.setEncoding("utf8");
process.stdin.resume();

let pin = "";
process.stdin.on("data", (input) => {
  for (const character of input) {
    if (character === "\u0003" || character === "\r" || character === "\n") {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      if (character === "\u0003") return;
      if (!/^[0-9]{4}$/.test(pin)) {
        process.stderr.write("PIN harus terdiri dari tepat empat angka ASCII.\n");
        process.exitCode = 1;
        return;
      }
      const salt = randomBytes(16);
      const hash = scryptSync(pin, salt, 32).toString("hex");
      process.stdout.write(`ADMIN_PIN_HASH=scrypt:${salt.toString("hex")}:${hash}\nADMIN_COOKIE_SECRET=${randomBytes(32).toString("hex")}\n`);
      return;
    }
    if (character === "\u007f" || character === "\b") pin = pin.slice(0, -1);
    else if (pin.length < 5) pin += character;
  }
});
