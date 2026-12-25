# Fire Incident Tactical Worksheet

An electronic version of the worksheet an incident commander fills in at a fire.
It runs in the browser on a tablet, a phone or a computer. Any fire department can
use it, with its own name, crews, times and lists.

**Use it at [bell-kevin.github.io/firemanApp](https://bell-kevin.github.io/firemanApp/).**

**This is an aid, not an accountability system.** Keep using your department's own
tags, boards and radio procedures. A phone can break, lock or run out of battery.

![The worksheet on a tablet, with five crews at work](screenshots/tablet.png)

<img src="screenshots/phone.png" alt="The same incident on a phone" width="280">

## What it does

- **Crews:** add your own, with the number of people on each. They move from Enroute to Ready For Assignment, to a card, to Rehab.
- **Assignments:** tap a crew and then what it will do, or drag either one onto a card. Two crews can share an assignment.
- **Crew timers:** each crew has its own. It turns amber 5 minutes before the alert (halfway, for an alert under 10 minutes) and red at the alert, and the alert comes back every 5 minutes until the crew is out.
- **PAR:** a reminder every 20 minutes or as often as you set, at each benchmark, when the strategy changes, when crews are ordered out, and for a MAYDAY. Crews are checked off one by one. A crew that didn't answer stays on a red alert until it is found.
- **MAYDAY:** one tap starts a clock and your checklist, with room for who, where, what and air.
- **Log:** everything is written down with the time. Share it, copy it or save it as a file afterwards.

Every entry is saved on the device the moment it is made. Closing the app, a locked
screen or a restart doesn't lose the incident, and the timers are still right.

## What it can't do

- It can't sound a reminder while the phone is locked or another app is in front. It keeps the screen on during an incident, where the browser allows that. A reminder that came due in the meantime shows as soon as the app is back.
- A crew's timer counts time. It doesn't know how much air the crew has left.
- Nothing is sent anywhere, so two phones don't share a board.
- Crews and logs are kept only in the browser you opened it in. A private window, or clearing the browser's data, erases them.
- An iPhone can clear a website's saved data after a week without a visit. Share the logs you want to keep.

## Install it

Open it once with a signal and wait for "✓ Saved on this device" on the first screen.
After that it opens with no signal.

- **Android:** open it in Chrome and tap Install on the first screen.
- **Computers:** open it in Chrome or Edge and click Install on the first screen.
- **iPhone and iPad:** open it in Safari, tap Share, then Add to Home Screen. Do that before you add your crews, because the installed app starts empty.

The first screen says so when something is wrong:

- **"The app is not saved":** a file didn't arrive. Check the signal and tap Try again.
- **"This browser can't save the app":** it would not open without a signal. Use Chrome, or Safari on an iPhone.
- **"This browser is not saving your crews or logs":** everything is lost when you close it. Use another browser.

A newer version never replaces the app while you have it open during an incident. If you
close the app completely and open it again, you may get the newer version. The incident
is still on it, with its timers.

## Set it up for your department

Tap Change on the first screen. During an incident it is the Settings button, which
on a phone is under Log. What you set stays on that device, so set up each one.

- **Name:** your department's name goes at the top of the worksheet and of the logs you share.
- **Times:** pick a number of minutes, type any other whole number up to 999, or turn it off.
- **Assignment list:** add and remove assignments. This applies to the next incident.
- **MAYDAY checklist:** reword, add, remove and reorder the steps. This applies to the next MAYDAY. One that was already called keeps its own list, and so do older logs.

Both lists have a button that puts the original back. The size-up, the benchmarks,
the place buttons and the two orders to come out can't be changed yet.

| Time | Starts at | Where it comes from |
| --- | --- | --- |
| Elapsed time marks | 5 minutes | The Davis County guide |
| PAR | 20 minutes | The Davis County guide |
| Crew timer alert | 20 minutes | **Nobody's rule.** Set your own |

What it starts with follows the *Field Operations Guide* (2022) for Davis County, Utah, as
[published by South Davis Metro Fire](https://www.sdmetrofire.gov/_files/ugd/39b2d8_adf07f7ac9164d5a81fb3cf1db74c1b0.pdf):
its size-up, benchmarks, 5 and 20 minute notices, and ERUPT-T-T list for a MAYDAY.
Other departments differ. [Lehi](https://lehi-ut.gov/wp-content/uploads/2024/05/Accountability-PAR.pdf)
also recommends 20 minutes, and [Nelson County, Virginia](https://www.nelsoncounty-va.gov/wp-content/uploads/2024/05/02-002-Par-Checks.pdf)
calls for a PAR every 10.

## Run it

```sh
npm install
npm run dev
```

`npm test` checks the timers and the log. `npm run test:browser` uses the app in a
real browser, after `npx playwright install`.

== We're Using GitHub Under Protest ==

This project is currently hosted on GitHub.  This is not ideal; GitHub is a
proprietary, trade-secret system that is not Free and Open Source Software
(FOSS).  We are deeply concerned about using a proprietary system like GitHub
to develop our FOSS project. I have a [website](https://kevinbell.dev) where the
project contributors are actively discussing how we can move away from GitHub
in the long term.  We urge you to read about the [Give up GitHub](https://GiveUpGitHub.org) campaign 
from [the Software Freedom Conservancy](https://sfconservancy.org) to understand some of the reasons why GitHub is not 
a good place to host FOSS projects.

If you are a contributor who personally has already quit using GitHub, please
email me at **bellKevin@pm.me** for how to send us contributions without
using GitHub directly.

Any use of this project's code by GitHub Copilot, past or present, is done
without our permission.  We do not consent to GitHub's use of this project's
code in Copilot.

![Logo of the GiveUpGitHub campaign](https://sfconservancy.org/img/GiveUpGitHub.png)
