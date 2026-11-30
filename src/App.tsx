import { ReactElement, Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import BottomNav from './components/BottomNav';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import NavTour from './components/NavTour';
import WhatsNewOverlay from './components/WhatsNewOverlay';
import LeaderClaimPrompt from './components/LeaderClaimPrompt';
import ReportIssueButton from './components/ReportIssueButton';
import SideNav from './components/SideNav';
import ConnectionBanner from './components/ConnectionBanner';
import ConsentBanner from './components/ConsentBanner';
import RequireAuth from './auth/RequireAuth';
import { useAuth } from './auth/AuthProvider';
import NotFoundScreen from './screens/NotFoundScreen';
import { useRegisterCustomWarbands } from './hooks/useCustomWarbands';
import { usePageviews } from './lib/usePageviews';
import { strings } from './strings';
import LoginScreen from './screens/LoginScreen';
import RegisterScreen from './screens/RegisterScreen';
import HomeScreen from './screens/HomeScreen';
import WarbandListScreen from './screens/WarbandListScreen';

// Roster and Account were eager, which put the whole warband registry (every
// warband data file) and the game-data catalogues into the first-load bundle
// for someone who only opened Home. They're lazy now, and prefetched once the
// first screen is idle (below), so in practice the chunk is already cached
// when the user taps into a warband.
const loadRosterScreen = () => import('./screens/RosterScreen');
const loadSettingsScreen = () => import('./screens/account/AccountScreen');
const RosterScreen = lazy(loadRosterScreen);
const AccountScreen = lazy(loadSettingsScreen);
const AccountSettingsScreen = lazy(() => import('./screens/account/AccountSettingsScreen'));
const AccountDataScreen = lazy(() => import('./screens/account/AccountDataScreen'));
const AccountAboutScreen = lazy(() => import('./screens/account/AccountAboutScreen'));
const MyReportsScreen = lazy(() => import('./screens/account/MyReportsScreen'));

const AdminLayout = lazy(() => import('./screens/admin/AdminLayout'));
const AdminOverviewScreen = lazy(() => import('./screens/admin/AdminOverviewScreen'));
const AdminIssuesScreen = lazy(() => import('./screens/admin/AdminIssuesScreen'));
const AdminPlayersScreen = lazy(() => import('./screens/admin/AdminPlayersScreen'));
const AdminCampaignsScreen = lazy(() => import('./screens/admin/AdminCampaignsScreen'));
const AdminCampaignDetailScreen = lazy(() => import('./screens/admin/AdminCampaignDetailScreen'));
const AdminDeletedWarbandsScreen = lazy(() => import('./screens/admin/AdminDeletedWarbandsScreen'));
const AdminCustomWarbandsScreen = lazy(() => import('./screens/admin/AdminCustomWarbandsScreen'));
const AdminMaintenanceScreen = lazy(() => import('./screens/admin/AdminMaintenanceScreen'));
const AdminUserScreen = lazy(() => import('./screens/admin/AdminUserScreen'));
const AdminUserBattlesScreen = lazy(() => import('./screens/admin/AdminUserBattlesScreen'));
const AdminWarbandRosterScreen = lazy(() => import('./screens/admin/AdminWarbandRosterScreen'));

const DesignSandboxScreen = lazy(() => import('./screens/DesignSandboxScreen'));

const ChangelogScreen = lazy(() => import('./screens/ChangelogScreen'));

const RulesScreen = lazy(() => import('./screens/RulesScreen'));

const RuleDetailScreen = lazy(() => import('./screens/RuleDetailScreen'));

const PostBattleWizard = lazy(() => import('./screens/postBattle/PostBattleWizard'));

const TradingPostScreen = lazy(() => import('./screens/TradingPostScreen'));

const WarbandPrintScreen = lazy(() => import('./screens/WarbandPrintScreen'));
// §43 / §44 — the event sheet, and the public Resources page with blank sheets.
const EventSheetScreen = lazy(() => import('./screens/eventSheet/EventSheetScreen'));
const ResourcesScreen = lazy(() => import('./screens/ResourcesScreen'));
const BlankEventSheetScreen = lazy(() => import('./screens/eventSheet/BlankEventSheetScreen'));
const BlankRosterScreen = lazy(() => import('./screens/BlankRosterScreen'));

const DiceRollerScreen = lazy(() => import('./screens/DiceRollerScreen'));

const WarbandCompareScreen = lazy(() => import('./screens/WarbandCompareScreen'));

const PreBattleScreen = lazy(() => import('./screens/PreBattleScreen'));

const DuringBattleScreen = lazy(() => import('./screens/DuringBattleScreen'));

const GalleryScreen = lazy(() => import('./screens/GalleryScreen'));
// §38 — handles its own signed-out state, so it isn't wrapped in `guarded`.
const PlayerProfileScreen = lazy(() => import('./screens/PlayerProfileScreen'));
const EditProfileScreen = lazy(() => import('./screens/EditProfileScreen'));
const PlayerDirectoryScreen = lazy(() => import('./screens/PlayerDirectoryScreen'));

const SharedWarbandScreen = lazy(() => import('./screens/SharedWarbandScreen'));

const CampaignScreen = lazy(() => import('./screens/CampaignScreen'));
const CampaignEventsScreen = lazy(() => import('./screens/CampaignEventsScreen'));
const CampaignCalendarScreen = lazy(() => import('./screens/CampaignCalendarScreen'));
const CampaignEventScreen = lazy(() => import('./screens/CampaignEventScreen'));

const MyCampaignsScreen = lazy(() => import('./screens/MyCampaignsScreen'));
const CampaignRedirect = lazy(() => import('./screens/CampaignRedirect'));

const ModelDetailScreen = lazy(() => import('./screens/ModelDetailScreen'));

const HenchmenDetailScreen = lazy(() => import('./screens/HenchmenDetailScreen'));

const AddHeroScreen = lazy(() => import('./screens/AddHeroScreen'));

const AddHenchmenScreen = lazy(() => import('./screens/AddHenchmenScreen'));

const AddHiredSwordScreen = lazy(() => import('./screens/AddHiredSwordScreen'));

const NewWarbandScreen = lazy(() => import('./screens/NewWarbandScreen'));

const CustomWarbandsScreen = lazy(() => import('./screens/CustomWarbandsScreen'));
const CustomWarbandGalleryScreen = lazy(() => import('./screens/CustomWarbandGalleryScreen'));

const CustomWarbandEditScreen = lazy(() => import('./screens/CustomWarbandEditScreen'));

const WarbandPickerScreen = lazy(() => import('./screens/WarbandPickerScreen'));
const PlayScreen = lazy(() => import('./screens/PlayScreen'));

// Solo mode (beta) — client-only, its own store, no server writes.
const SoloSetupScreen = lazy(() => import('./screens/solo/SoloSetupScreen'));
const SoloBattleScreen = lazy(() => import('./screens/solo/SoloBattleScreen'));
const SoloCollectionScreen = lazy(() => import('./screens/solo/SoloCollectionScreen'));
const MapGeneratorScreen = lazy(() => import('./screens/MapGeneratorScreen'));
const WarbandRulesScreen = lazy(() => import('./screens/WarbandRulesScreen'));

const ForgotPasswordScreen = lazy(() => import('./screens/ForgotPasswordScreen'));

const ResetPasswordScreen = lazy(() => import('./screens/ResetPasswordScreen'));

/**
 * Shown while a route's chunk downloads.
 *
 * Deliberately the same wording RequireAuth uses while restoring a session, so
 * the two waits look like one thing to the user rather than two different
 * stalls. Most navigations never show it — the chunk is usually cached by the
 * time it's needed.
 */
function RouteFallback() {
  return (
    <div className="min-h-full flex items-center justify-center">
      <p className="text-bone-300">{strings.common.loading}</p>
    </div>
  );
}

/** Wraps a route element in the auth gate, redirecting to /login when signed out. */
function guarded(element: ReactElement) {
  return <RequireAuth>{element}</RequireAuth>;
}

/**
 * The app shell: navigation plus the routed screen content.
 *
 * Reference content (Home, Rules, Skills, changelog) is public — it's static
 * game data that needs no account, and keeping it open means the rules are
 * usable at the table by anyone. Everything that reads or writes *your* data
 * (warbands, battles, trading, campaign, data export/import) sits behind
 * `guarded`, since those rows are owned by a user and RLS-scoped.
 */
function AppShell() {
  // Load the signed-in user's custom warband types into the module registry so
  // the factory, roster and health check resolve them like a bundled type.
  useRegisterCustomWarbands();

  // Warm the two primary-tab chunks after first paint, when the network is
  // otherwise quiet — the download the lazy split saved from the first load,
  // spent where it can't delay anything. Signed-in players only: they're the
  // ones about to open a roster, and the chunks bring the game-data catalogues
  // with them — a mobile visitor reading the rules shouldn't pay for that.
  // Failure is harmless: the route loads (or recovers, via ChunkErrorBoundary)
  // when actually visited.
  const { user } = useAuth();
  const signedIn = !!user;
  useEffect(() => {
    if (!signedIn) return;
    const warm = () => {
      void loadRosterScreen().catch(() => {});
      void loadSettingsScreen().catch(() => {});
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(warm, 2000);
    return () => window.clearTimeout(t);
  }, [signedIn]);

  return (
    <div className="min-h-full md:flex md:items-start">
      <SideNav />
      <div className="flex-1 min-w-0 pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0 print:pb-0">
        <ConnectionBanner />
<div className="mx-auto w-full max-w-4xl">
          <Suspense fallback={<RouteFallback />}>
      <Routes>
            {/* --- Public: static reference content --- */}
            <Route path="/" element={<HomeScreen />} />
            <Route path="/rules" element={<RulesScreen />} />
            {/* The per-warband reference view (§5.4). Public, and nested under
                /rules so it sits in the reference family — /warbands/:id is the
                guarded roster, which is why this can't be /warbands/:slug. */}
            <Route path="/rules/warbands/:warbandSlug" element={<WarbandRulesScreen />} />
            <Route path="/rules/custom-warbands" element={<CustomWarbandGalleryScreen />} />
            <Route path="/rules/:ruleId" element={<RuleDetailScreen />} />
            {/* Public, like the rest of the Rules reference it is reached from —
                a dice roller behind a login is useless at the table. */}
            <Route path="/dice" element={<DiceRollerScreen />} />
            {/* Battlefield generator — public like the dice roller; uses your
                terrain library when signed in, generic terrain otherwise. */}
            <Route path="/map" element={<MapGeneratorScreen />} />
            <Route path="/account" element={<AccountScreen />} />
            {/* §40.4 — Account's sub-screens. Data needs an account; settings
                and about work signed out (theme, install, the rules' sources). */}
            <Route path="/account/settings" element={<AccountSettingsScreen />} />
            <Route path="/account/data" element={guarded(<AccountDataScreen />)} />
            <Route path="/account/about" element={<AccountAboutScreen />} />
            {/* §41 — your own reports and the replies to them. */}
            <Route path="/account/reports" element={guarded(<MyReportsScreen />)} />
            {/* The tab was renamed Settings -> Profile. Redirects rather
                than a bare rename, so a bookmark or an old changelog link
                still lands somewhere. */}
            {/* Two renames deep now: Settings became Profile, Profile became
                Account. Both old paths still resolve, so links shared in
                the group chat and anyone's bookmarks keep working. */}
            <Route path="/settings" element={<Navigate to="/account" replace />} />
            <Route path="/profile" element={<Navigate to="/account" replace />} />
            <Route path="/settings/changelog" element={<Navigate to="/account/changelog" replace />} />
            <Route path="/profile/changelog" element={<Navigate to="/account/changelog" replace />} />
            {/* Not linked from the nav. The gate is in the database —
                `issue_reports` and `admin_stats()` are admin-only, so a
                non-admin reaching this URL gets nothing to read. */}
            {/* §4.9.1 — the admin area is a nested layout: the gate + tab strip
                live on the shell once, every sub-route inherits them. */}
            <Route path="/admin" element={guarded(<AdminLayout />)}>
              <Route index element={<Navigate to="/admin/overview" replace />} />
              <Route path="overview" element={<AdminOverviewScreen />} />
              <Route path="issues" element={<AdminIssuesScreen />} />
              <Route path="players" element={<AdminPlayersScreen />} />
              <Route path="players/:userId" element={<AdminUserScreen />} />
              <Route path="players/:userId/battles" element={<AdminUserBattlesScreen />} />
              <Route path="players/:userId/warbands/:warbandId" element={<AdminWarbandRosterScreen />} />
              {/* Same screen, reached from an issue report, where the owner isn't known up front. */}
              <Route path="warbands/:warbandId" element={<AdminWarbandRosterScreen />} />
              <Route path="campaigns" element={<AdminCampaignsScreen />} />
              <Route path="campaigns/:id" element={<AdminCampaignDetailScreen />} />
              <Route path="custom-warbands" element={<AdminCustomWarbandsScreen />} />
              <Route path="deleted-warbands" element={<AdminDeletedWarbandsScreen />} />
              <Route path="maintenance" element={<AdminMaintenanceScreen />} />
            </Route>
            {/* Old per-player URL, before the split. */}
            <Route path="/admin/users/:userId" element={<Navigate to="/admin/players" replace />} />
            <Route path="/account/changelog" element={<ChangelogScreen />} />
            {/* §39.3 — the profile form, moved off the Account screen. */}
            <Route path="/account/profile" element={guarded(<EditProfileScreen />)} />
            {/* Warbands their owners chose to publish, plus the read-only roster
                behind each one. Public by design — an opted-in roster you can't
                show to someone without an account isn't really shared. The
                database enforces this independently (migration 0004). */}
            <Route path="/gallery" element={<GalleryScreen />} />
            <Route path="/players" element={<PlayerDirectoryScreen />} />
            <Route path="/players/:userId" element={<PlayerProfileScreen />} />
            <Route path="/rosters/:warbandId" element={<SharedWarbandScreen />} />

            {/* --- Requires an account: your warbands, battles and campaign --- */}
            {/* Solo mode (beta): app-original, client-only. Needs your warbands,
                so it sits behind the auth gate like the rest of /warbands. */}
            <Route path="/solo" element={guarded(<SoloSetupScreen />)} />
            <Route path="/solo/collection" element={guarded(<SoloCollectionScreen />)} />
            <Route path="/solo/:warbandId" element={guarded(<SoloBattleScreen />)} />

            <Route path="/warbands" element={guarded(<WarbandListScreen />)} />
            <Route path="/compare" element={guarded(<WarbandCompareScreen />)} />
            <Route path="/warbands/new" element={guarded(<NewWarbandScreen />)} />
            <Route path="/custom-warbands" element={guarded(<CustomWarbandsScreen />)} />
            <Route path="/custom-warbands/:id" element={guarded(<CustomWarbandEditScreen />)} />
            <Route path="/warbands/:warbandId" element={guarded(<RosterScreen />)} />
            <Route path="/warbands/:warbandId/add-hero" element={guarded(<AddHeroScreen />)} />
            <Route path="/warbands/:warbandId/add-henchmen" element={guarded(<AddHenchmenScreen />)} />
            <Route path="/warbands/:warbandId/add-hired-sword" element={guarded(<AddHiredSwordScreen />)} />
            <Route path="/warbands/:warbandId/hero/:modelId" element={guarded(<ModelDetailScreen kind="hero" />)} />
            <Route
              path="/warbands/:warbandId/hired-sword/:modelId"
              element={guarded(<ModelDetailScreen kind="hiredSword" />)}
            />
            <Route path="/warbands/:warbandId/henchmen/:groupId" element={guarded(<HenchmenDetailScreen />)} />
            <Route path="/warbands/:warbandId/pre-battle" element={guarded(<PreBattleScreen />)} />
            <Route path="/warbands/:warbandId/during-battle" element={guarded(<DuringBattleScreen />)} />
            <Route path="/warbands/:warbandId/post-battle" element={guarded(<PostBattleWizard />)} />
            <Route path="/warbands/:warbandId/trading" element={guarded(<TradingPostScreen />)} />
            <Route path="/warbands/:warbandId/print" element={guarded(<WarbandPrintScreen />)} />
            {/* §40.3 — the Play tab. /post-battle was its old address. */}
            {/* Public, like the dice roller and map it holds; starting a battle asks you to sign in. */}
            <Route path="/play" element={<PlayScreen />} />
            <Route path="/post-battle" element={<Navigate to="/play" replace />} />
            {/* §44 — public, like the rules: blank sheets anyone can print. */}
            <Route path="/resources" element={<ResourcesScreen />} />
            <Route path="/resources/event-sheet" element={<BlankEventSheetScreen />} />
            <Route path="/resources/roster" element={<BlankRosterScreen />} />
            <Route
              path="/trading"
              element={guarded(
                <WarbandPickerScreen
                  title={strings.trading.pickWarbandTitle}
                  prompt={strings.trading.pickWarbandPrompt}
                  emptyMessage={strings.trading.noWarbands}
                  destination={(id) => `/warbands/${id}/trading`}
                  skipWhenSingle
                />,
              )}
            />
            <Route path="/campaigns" element={guarded(<MyCampaignsScreen />)} />
            {/* §40.3 — a campaign has its own address; each tab is a path
                segment so Back, bookmarks and shared links all hold. */}
            <Route path="/campaigns/:campaignId" element={guarded(<CampaignScreen />)} />
            <Route path="/campaigns/:campaignId/events" element={guarded(<CampaignEventsScreen />)} />
            <Route path="/campaigns/:campaignId/calendar" element={guarded(<CampaignCalendarScreen />)} />
            <Route path="/campaigns/:campaignId/events/:eventId" element={guarded(<CampaignEventScreen />)} />
            {/* §43 — the event sheet: for a game night on the calendar, or one without (§43.11). */}
            <Route path="/campaigns/:campaignId/events/:eventId/sheet" element={guarded(<EventSheetScreen />)} />
            <Route path="/campaigns/:campaignId/sheet" element={guarded(<EventSheetScreen />)} />
            <Route path="/campaigns/:campaignId/ledger" element={guarded(<CampaignScreen ledger />)} />
            <Route path="/campaigns/:campaignId/:tab" element={guarded(<CampaignScreen />)} />
            {/* The old "active campaign" addresses, and anything beneath them. */}
            <Route path="/campaign" element={guarded(<CampaignRedirect />)} />
            <Route path="/campaign/*" element={guarded(<CampaignRedirect />)} />
            {/* Where standings used to link; kept so older in-app links still land. */}
            <Route path="/campaign/warbands/:warbandId" element={guarded(<SharedWarbandScreen />)} />

            {/* An unknown in-app route lands on a handled Not Found page (keeping
                the header and nav) rather than silently redirecting to Home. */}
            <Route path="*" element={<NotFoundScreen />} />
          </Routes>
      </Suspense>
        </div>
        {/* Below the routed content on every screen, so "this page" means the
            page you're actually looking at. */}
        <ReportIssueButton />
      </div>
      {/* The guided nav tour's overlay (§20.4): runs once for a new player,
          and again from Help & about (§40.2). */}
      <NavTour />
      {/* Catches a returning player up on changelog entries since their last
          visit; suppressed while the tour above would show. */}
      <WhatsNewOverlay />
      <LeaderClaimPrompt />
      <BottomNav />
    </div>
  );
}

/** Emits a `$pageview` on each route change. Rendered inside the router so it
 * can read the location; returns nothing. */
function RouteAnalytics() {
  usePageviews();
  return null;
}

export default function App() {
  return (
    // The whole app is mounted at /app, so the bare domain is free to be the
    // marketing landing page (served statically by the Worker). `basename` means
    // every Route path, Link and navigate() below stays written as `/warbands`,
    // `/campaign`, … and react-router serves them under /app automatically —
    // only things *outside* the router (the Supabase auth redirect, the PWA
    // start_url, the landing's own links) name /app explicitly.
    <BrowserRouter basename="/app">
      <RouteAnalytics />
      <ConsentBanner />
      {/* Wraps every route's lazy import, including AppShell's own nested
          Suspense — a chunk-load error there bubbles up past it to here,
          since AppShell has no boundary of its own. */}
      <ChunkErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
          {/* Auth screens render outside the app shell — no nav on the sign-in flow. */}
          <Route path="/login" element={<LoginScreen />} />
          <Route path="/register" element={<RegisterScreen />} />
          <Route path="/forgot-password" element={<ForgotPasswordScreen />} />
          <Route path="/reset-password" element={<ResetPasswordScreen />} />
          {/* Design workbench for spec §5 — not linked from the nav. */}
          <Route path="/design" element={<DesignSandboxScreen />} />
          <Route path="*" element={<AppShell />} />
          </Routes>
        </Suspense>
      </ChunkErrorBoundary>
    </BrowserRouter>
  );
}
