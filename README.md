# Adam's Tuning System

A free, open-source ECU map editor for VW Group 1.9 diesels. It runs in the browser, and ECU files never leave your device.

**[Open the app](https://adambradleyboyle-dev.github.io/Adams-tuning-system-/)** (nothing to install)

> **Experimental.** Tested on 20 sample EDC15P files, but no export has been flashed to a car yet. A wrong map or checksum can stop an engine starting or damage it. Always keep an untouched copy of your original read.

## Run it

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. On the GitHub page, choose **Code**, then **Download ZIP**, and unzip it.
3. Run `npm start` in that folder.
4. Open <http://localhost:8019> and choose **Try demo**, or open your own file.

There is nothing else to install.

## Edit a map

1. Open a full flash read of the ECU.
2. Pick a map on the left.
3. Drag across cells to select them, or tap a row or column heading. Arrow keys work too, with Shift to extend.
4. Type a number and press Enter, or use the buttons above the table.
5. Choose **Export file**. Your original file is never changed.

Many files hold two or three copies of each main map (for example manual and automatic). Make the same edit in every copy.

An export is named `_DO-NOT-FLASH` if the app could not correct and verify the checksums covering your edits.

## What is supported

| Engines (examples) | Usual ECU | Find maps | Correct checksums |
|---|---|---|---|
| AAZ, 1Y | None (mechanical pump) | n/a | n/a |
| 1Z, AHU, AFN | MSA15 / early EDC | Planned | Planned |
| ALH, AHF, ASV | EDC15V / VM+ | Experimental | Planned |
| AJM, ASZ, ARL, ATD | EDC15P | Named in 19 of 20 sample files | Verified in 19 of 20 sample files |
| BKC, BXE, BLS | EDC16 | Experimental | Planned |

ECUs vary by year and market, so check the label on yours. The app does not read from or write to the car.

See [the roadmap](docs/ROADMAP.md) for what comes next.

## Contributing

Run `npm test` before sending a change. Do not commit ECU files: the firmware belongs to its manufacturer.

You are responsible for keeping a modified car safe, insured and legal on the road, including its emissions equipment.

## Credits

- Map shapes and scaling were worked out with the help of [VAGEDCSuite](https://github.com/Blackfrosch/VAGEDCSuite), originally by Dilemma, and [EDC-Suite-Redux](https://github.com/royalsreafer/EDC-Suite-Redux) (MIT).
- The checksum method comes from [vag-checksum-fix](https://github.com/mtx-electronics/vag-checksum-fix) by MTX Electronics (GPL-3.0-or-later).

Licensed under [GPL-3.0](LICENSE). Not affiliated with Volkswagen or Bosch.
