import React, { Suspense, lazy } from "react";
import { Routes, Route } from "react-router";
import { Toaster } from "react-hot-toast";
import { UserContextProvider } from "./app/hooks/UserContext";

import BrowseAllShows from "./app/page";
import ShowPage from "./app/show/[showuuid]/page";
import NotFoundPage from "./app/not-found";

const WatchEpisodePage = lazy(() => import("./app/watch/[id]/page"));
const SearchPage = lazy(() => import("./app/search/page"));
const RandomPage = lazy(() => import("./app/random/page"));
const DownloadHomePage = lazy(() => import("./app/download/page"));
const DownloadShowPage = lazy(() => import("./app/download/[show_slug]/page"));
const DownloadSeasonPage = lazy(
	() => import("./app/download/[show_slug]/season/[season_id]/page"),
);
const InsideGamingPage = lazy(() => import("./app/inside-gaming/page"));
const InsideGamingShowPage = lazy(
	() => import("./app/inside-gaming/show/[show_slug]/page"),
);
const InsideGamingWatchPage = lazy(
	() => import("./app/inside-gaming/watch/[episode_id]/page"),
);
const SoundboardPage = lazy(() => import("./app/soundboard/page"));
const LoginPage = lazy(() => import("./app/login/page"));
const AuthCallbackPage = lazy(() => import("./app/auth/callback/AuthCallbackPage"));
const MyAccountPage = lazy(() => import("./app/user/account/page"));
const WatchHistoryPage = lazy(() => import("./app/user/history/page"));
const PrivacyPolicyPage = lazy(() => import("./app/legal/privacy/page"));
const HealthPage = lazy(() => import("./app/health/page"));

export default function App() {
	return (
		<>
			<div className='container mx-auto px-2 md:px-3 py-2 mb-32'>
				<UserContextProvider>
					<Suspense fallback={null}>
						<Routes>
							<Route path='/' element={<BrowseAllShows />} />
							<Route path='/show/:showuuid' element={<ShowPage />} />
							<Route path='/watch/:id' element={<WatchEpisodePage />} />
							<Route path='/search' element={<SearchPage />} />
							<Route path='/random' element={<RandomPage />} />
							<Route path='/download' element={<DownloadHomePage />} />
							<Route
								path='/download/:show_slug'
								element={<DownloadShowPage />}
							/>
							<Route
								path='/download/:show_slug/season/:season_id'
								element={<DownloadSeasonPage />}
							/>
							<Route path='/inside-gaming' element={<InsideGamingPage />} />
							<Route
								path='/inside-gaming/show/:show_slug'
								element={<InsideGamingShowPage />}
							/>
							<Route
								path='/inside-gaming/watch/:episode_id'
								element={<InsideGamingWatchPage />}
							/>
							<Route path='/soundboard' element={<SoundboardPage />} />
							<Route path='/login' element={<LoginPage />} />
							<Route path='/auth/callback' element={<AuthCallbackPage />} />
							<Route path='/user/account' element={<MyAccountPage />} />
							<Route path='/user/history' element={<WatchHistoryPage />} />
							<Route path='/legal/privacy' element={<PrivacyPolicyPage />} />
							<Route path='/health' element={<HealthPage />} />
							<Route path='*' element={<NotFoundPage />} />
						</Routes>
					</Suspense>
				</UserContextProvider>
			</div>
			<Toaster />
		</>
	);
}
