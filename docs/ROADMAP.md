# Roadmap

1. **Prove EDC15P.** Location, axis order and checksums are checked against sample files. Still to do: confirm scaling against another editor, flash a bench ECU, and support early 038906019AM software.
2. **EDC15V / VM+** (ALH and other pump engines): checksums and map names.
3. **EDC16** (later PD engines): checksums, map names and scaling.
4. **MSA15 / early EDC** (1Z, AHU, AFN).
5. **Editing help:** compare two files, copy edits between the two or three map banks, and warn when limits are exceeded.
6. **Read and write over a cable,** bench ECU first, with a compulsory backup and voltage checks.
7. **EDC17** (1.6 and 2.0 common rail, which replaced the 1.9 around 2010).

## Rules

- Never call an export safe unless its checksums verified both before and after editing.
- Never commit manufacturer firmware. Tests use the made-up image in `src/core/demo.js`.
