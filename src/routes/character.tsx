import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { optionalNonEmptyParam } from "../shared/schemas";
import {
  CharacterOverview,
  characterTabs,
  type CharacterTab,
} from "../features/character/character-overview";
import {
  CharacterDiaries,
  CharacterQuests,
  CharacterSkills,
} from "../features/character/character-sections";
import {
  ProfileBar,
  ProfileFooter,
  ProfileLookup,
  ProfileStatus,
} from "../features/character/profile-bar";
import {
  useProfileCharacter,
  useRuneProfile,
} from "../features/character/runeprofile";
import { Panes, Shell, tabClass } from "../shared/shell";
import "../features/storage/storage-log.css";
import "../features/character/character.css";

const tabKeys = Object.keys(characterTabs) as [CharacterTab, ...CharacterTab[]];
const characterSearchSchema = z.object({
  character: optionalNonEmptyParam,
  tab: z.enum(tabKeys).optional().catch(undefined),
});

export const Route = createFileRoute("/character")({
  validateSearch: characterSearchSchema,
  head: () => ({ meta: [{ title: "Character | OSRSKit" }] }),
  component: CharacterPage,
});

function CharacterPage() {
  const { character: requested, tab = "overview" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { waiting, active, lookupName, openCharacters, syncStorage } =
    useProfileCharacter(requested);
  const { state, refresh } = useRuneProfile(lookupName);

  const pick = (name: string) => {
    syncStorage(name);
    void navigate({
      search: (last) => ({ ...last, character: name }),
    });
  };

  if (waiting) {
    return (
      <Shell title="Character" closable className="page-waiting">
        {null}
      </Shell>
    );
  }

  const profile = state.status === "ready" ? state.profile : undefined;
  const shownName = profile?.username ?? active?.name;

  return (
    <Shell
      title={"Character" + (shownName ? " - " + shownName : "")}
      closable
      bar={
        <ProfileBar
          current={shownName}
          openCharacters={openCharacters}
          onPick={pick}
          onRefresh={refresh}
          refreshing={state.status === "ready" && state.refreshing}
          canRefresh={Boolean(lookupName)}
        />
      }
      footer={
        profile && (
          <ProfileFooter
            username={profile.username}
            updatedAt={profile.updatedAt}
          />
        )
      }
    >
      {!active ? (
        <ProfileLookup
          title="Look up a character"
          description="See levels, quests, achievement diaries and combat achievements from RuneProfile."
          openCharacters={openCharacters}
          onPick={pick}
        />
      ) : state.status === "ready" ? (
        <>
          <nav className="osrs-tabs-list tab-line" aria-label="Character pages">
            {(Object.keys(characterTabs) as CharacterTab[]).map((key) => (
              <Link
                key={key}
                className={tabClass}
                to="/character"
                search={{
                  character: requested,
                  tab: key === "overview" ? undefined : key,
                }}
                aria-current={key === tab ? "page" : undefined}
                data-active={key === tab || undefined}
              >
                {characterTabs[key]}
              </Link>
            ))}
          </nav>
          <Panes label={characterTabs[tab]}>
            {tab === "overview" && (
              <CharacterOverview
                profile={state.profile}
                requested={requested}
              />
            )}
            {tab === "skills" && (
              <CharacterSkills skills={state.profile.skills} />
            )}
            {tab === "quests" && (
              <CharacterQuests quests={state.profile.quests} />
            )}
            {tab === "diaries" && (
              <CharacterDiaries diaries={state.profile.diaries} />
            )}
          </Panes>
        </>
      ) : (
        <ProfileStatus
          active={active}
          state={state.status === "idle" ? { status: "loading" } : state}
          onPick={pick}
          onRetry={refresh}
        />
      )}
    </Shell>
  );
}
