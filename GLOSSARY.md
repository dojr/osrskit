# OSRSKit

OSRSKit helps players organize their characters and track their progress across game modes.

## Language

**Character**:
An individual playable OSRS identity that persists across name changes and can have several **Character Profiles**.
_Avoid_: Account, export

**Character Profile**:
One **Character**’s independent progression in a game mode or a particular season of that mode. Each progression reset starts a separate profile with its own storage, loot, skills and history.
_Avoid_: Alternate character, storage file

**Account Type**:
The play restrictions of a **Character Profile**, such as Ultimate Ironman. Changing restrictions preserves the profile’s progression.
_Avoid_: Game mode

**OSRSKit Account**:
A user’s identity in OSRSKit for syncing and accessing private data across devices. It can include **Characters** from multiple **Jagex Accounts**.
_Avoid_: Jagex Account

**Jagex Account**:
An external account that manages one or more **Characters**.
_Avoid_: OSRSKit Account

**Character Lookup**:
A temporary view of a **Character** by display name. Looking someone up leaves the user’s saved character list unchanged.
_Avoid_: Adding a character

**Active Profile**:
The **Character Profile** selected for ordinary navigation in the current tab or app. A temporary **Character Lookup** leaves this selection intact.
_Avoid_: Last imported character

**Data Source**:
An origin of information about a **Character** or **Character Profile**, such as Loot Logger or Dude, Where’s My Stuff?.
_Avoid_: Character, profile

**Observation**:
What a **Data Source** reported about a **Character** or **Character Profile** at a particular time. A confirmed empty bank is an observation even though it contains no items.
_Avoid_: Import time, current state

**Coverage**:
What a **Data Source** can report and which parts it has actually observed. A supported location that has never been seen is unknown, while a location the source cannot report is unsupported.
_Avoid_: Availability

**Source Association**:
A reversible link between records from a **Data Source** and the **Character** or **Character Profile** they describe.
_Avoid_: Ownership verification

**External Identifier**:
A reference another system uses to identify a **Character**, such as a RuneLite account hash.
_Avoid_: Display name, proof of ownership

**Daily Snapshot**:
The last known state of a **Character Profile** for a player’s calendar day, derived from the **Observations** available for that day.
_Avoid_: Daily activity

**History Mode**:
The choice of local or cloud history for recording and querying all historical datasets.
_Avoid_: Game mode, account sync

**Character Sync**:
An opt-in arrangement that keeps selected categories of a **Character**’s data up to date across devices through an **OSRSKit Account**. The active **History Mode** determines where historical records go.
_Avoid_: Sign-in, backup

**Archived Character**:
A **Character** hidden from the usual selector whose retained data remains available for history and comparisons. Its cloud records are read-only and use storage without occupying a **Sync Slot**.
_Avoid_: Deleted character

**Sync Slot**:
Capacity for one actively syncing **Character** and all its **Character Profiles** across devices.
_Avoid_: Profile limit

**Ignored Character**:
A **Character** excluded from automatic discovery until the player reverses the exclusion.
_Avoid_: Archived character

**Observed Wealth**:
The value of a **Character Profile**’s recorded holdings at a stated time and set of prices. Gaps, stale observations and possible overlaps can make the estimate incomplete.
_Avoid_: Profit

**Timeline Event**:
A recorded milestone or activity in a **Character Profile**’s progression that can remain on the timeline without a picture.
_Avoid_: Screenshot

**Timeline Highlight**:
One of up to two pictures automatically selected for a **Character** in a calendar month across its profiles.
_Avoid_: Manual upload, pinned photo
