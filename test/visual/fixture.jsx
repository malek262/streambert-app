import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/i18n";
import "../../src/styles/global.css";
import "../../src/styles/cards.css";
import "../../src/styles/detail.css";
import DiscoverBuilder from "../../src/components/discover/DiscoverBuilder";
import { createModel, getPresets } from "../../src/utils/discoveryModel.mjs";
import { PrimaryRating, RatingChips } from "../../src/components/RatingsPanel";
import PlayerDialogs from "../../src/components/PlayerDialogs";
import ProviderHealth from "../../src/components/ProviderHealth";
import ArabicSourcePicker from "../../src/components/ArabicSourcePicker";
import { RankedShelf } from "../../src/components/HomeRow";
import Sidebar from "../../src/components/Sidebar";
import MediaCard from "../../src/components/MediaCard";
import Rail from "../../src/components/Rail";
import usePageScroll from "../../src/utils/usePageScroll";
import ProviderMark from "../../src/components/ProviderMark";

const movies = Array.from({ length: 10 }, (_, i) => ({
  id: i + 1,
  title: `Midnight ${i + 1}`,
  media_type: "movie",
  release_date: "2020-01-01",
  genre_ids: [80, 18],
  vote_average: 7.3,
}));

function ShelfFixture() {
  const [watched, setWatched] = useState({ movie_1: true });
  const [page, setPage] = useState("home");
  const mainRef = usePageScroll(page);
  const [saved, setSaved] = useState(movies.slice(0, 2));
  return (
    <>
      <Sidebar
        savedList={saved}
        onChangeShortcut={(item) => setSaved((list) => list.filter((x) => x !== item))}
        page={page}
        onNavigate={setPage}
        onDiscover={() => setPage("discover")}
      />
      <main className="main" ref={mainRef} data-page={page}>
        <RankedShelf items={movies} title="Top 10 Today" ratingsMap={{}} />
        <div className="section discover-grid">
          <Rail label="Watchlist">
            {movies.map((item) => (
              <MediaCard
                key={item.id}
                item={item.id === 2 ? { ...item, media_type: "tv" } : item}
                watched={watched}
                onMarkWatched={(key) =>
                  setWatched((prev) => ({ ...prev, [key]: true }))
                }
                onMarkUnwatched={(key) =>
                  setWatched((prev) => ({ ...prev, [key]: false }))
                }
                menuItems={[{ label: "Hide from Home", onClick: () => {} }]}
                imdbRating={8.5}
                onToggleSave={() => {}}
              />
            ))}
          </Rail>
        </div>
        <div className="provider-row provider-row--production">
          <ProviderMark name="Netflix" logo="/fixture-a.png" />
          <ProviderMark name="Netflix Standard with Ads" logo="/fixture-b.png" />
        </div>
        <div style={{ height: "100vh" }} />
      </main>
    </>
  );
}

const CATEGORIES = {
  movies: { kind: "discover", mediaType: "movie" },
  series: { kind: "discover", mediaType: "tv" },
};
const sessionKeyOf = (category) =>
  `${category.kind}:${category.id || "default"}:${category.mediaType}`;

// Stands in for DiscoverPage: its state must survive a visit to a title.
function DiscoverSession({ category, hidden, onOpen }) {
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [results, setResults] = useState([]);
  const search = () => {
    setApplied(query);
    setResults(
      movies.filter((movie) => movie.title.toLowerCase().includes(query.toLowerCase())),
    );
  };
  return (
    <div
      className="discover-page"
      data-session={sessionKeyOf(category)}
      style={hidden ? { display: "none" } : undefined}
    >
      <input
        className="db-input"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <button type="button" className="db-btn db-btn--primary" onClick={search}>
        Search
      </button>
      <span className="db-chip db-chip--active" data-applied>
        {applied}
      </span>
      <div className="cards-grid discover-grid">
        {results.map((item) => (
          <button
            type="button"
            key={item.id}
            className="session-result"
            onClick={() => onOpen(item)}
          >
            {item.title}
          </button>
        ))}
      </div>
      <div style={{ height: "150vh" }} />
    </div>
  );
}

// Mirrors App: the session stays mounted (hidden) for as long as a Discover
// entry is on the navigation stack, and its offset returns with it.
function SessionFixture() {
  const [page, setPage] = useState("home");
  const [selected, setSelected] = useState(null);
  const [stack, setStack] = useState([]);

  const navigate = (next, data = null) => {
    setStack((previous) => [...previous, { page, selected }]);
    setSelected(data);
    setPage(next);
  };
  const back = () => {
    const last = stack[stack.length - 1];
    if (!last) return;
    setStack((previous) => previous.slice(0, -1));
    setPage(last.page);
    setSelected(last.selected);
  };

  const category =
    page === "discover"
      ? selected
      : [...stack].reverse().find((entry) => entry.page === "discover")?.selected;
  const mainRef = usePageScroll(
    page,
    selected,
    category ? sessionKeyOf(category) : null,
  );

  return (
    <main className="main" ref={mainRef} data-page={page}>
      <div className="session-nav">
        <button
          type="button"
          className="db-btn"
          data-open="movies"
          onClick={() => navigate("discover", CATEGORIES.movies)}
        >
          Movies
        </button>
        <button
          type="button"
          className="db-btn"
          data-open="series"
          onClick={() => navigate("discover", CATEGORIES.series)}
        >
          Series
        </button>
        <button type="button" className="db-btn" data-back onClick={back}>
          Back
        </button>
      </div>
      {category && (
        <DiscoverSession
          key={sessionKeyOf(category)}
          category={category}
          hidden={page !== "discover"}
          onOpen={(item) => navigate("movie", item)}
        />
      )}
      {page === "home" && <div style={{ height: "150vh" }} />}
      {page === "movie" && (
        <div className="session-detail">
          <h1 className="discover-title">{selected?.title}</h1>
          <div style={{ height: "150vh" }} />
        </div>
      )}
    </main>
  );
}

function PlaybackFixture() {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(null);
  return (
    <main className="detail-page" style={{ padding: 20 }}>
      <div className="detail-ratings">
        <PrimaryRating ratings={{ imdb: { value: 8.4, votes: 31400 } }} />
        <RatingChips ratings={{ tomatoes: { value: 80 }, letterboxd: { value: 4.4 }, trakt: { value: 87 } }} />
      </div>
      <div className="player-wrap" data-picked={picked} />
      <button data-open-picker onClick={() => setOpen(true)}>Pick title</button>
      {open && (
        <PlayerDialogs>
          <ArabicSourcePicker
            sourceLabel="FaselHD"
            candidates={[1, 2].map(id => ({ id, title: `مسلسل Example ${id}`, type: "tv", season: 1 }))}
            onClose={() => setOpen(false)}
            onPick={candidate => { setPicked(candidate.id); setOpen(false); }}
          />
        </PlayerDialogs>
      )}
    </main>
  );
}

function Fixture() {
  const [model, setModel] = useState(createModel);
  return (
    <main className="discover-page">
      <h1 className="discover-title">Discover</h1>
      <DiscoverBuilder
        model={model}
        mode="browse"
        backend="tmdb"
        mediaType="movie"
        hasMdblistKey
        showBackendSwitch
        onChange={setModel}
        onApply={setModel}
        presets={getPresets("tmdb", "movie")}
      />
      <PrimaryRating ratings={{ imdb: { value: 7.1, votes: 1832 } }} />
    </main>
  );
}

const view = location.search.replace("?view=", "");
function HealthFixture() {
  const stamp = Date.now();
  return (
    <main style={{ padding: 18, maxWidth: 760 }}>
      <ProviderHealth status={{ version: "2026-12-27.1", updatedAt: stamp, lastCheckedAt: stamp,
        providers: ["FaselHD", "Wecima", "Shahid4u", "AlooyTV"].map(name => ({ id: name, name, enabled: true, seeds: ["https://example.test"] })),
      }} monitor={{ version: "2026-12-27.1", checkedAt: stamp, providers: { FaselHD: "matched", Wecima: "placeholder", Shahid4u: "restricted" } }} />
    </main>
  );
}
const shelf = view === "shelf";
const session = view === "session";
if (shelf || session) document.body.classList.add("no-anim");
createRoot(document.getElementById("root")).render(
  view === "health" ? <HealthFixture /> : view === "playback" ? <PlaybackFixture /> : session ? <SessionFixture /> : shelf ? <ShelfFixture /> : <Fixture />,
);
