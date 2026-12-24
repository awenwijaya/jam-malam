// Dimuat hanya saat server dijalankan app Mac: begitu app-nya hilang, server ikut berhenti.
process.stdin.resume();
for (const event of ['end', 'close', 'error']) process.stdin.on(event, () => process.exit(0));
