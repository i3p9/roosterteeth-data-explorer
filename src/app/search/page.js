import { useEffect, useState } from "react";
import SearchResultContainer from "../components/molecules/SearchResultContainer/SearchResultContainer";
import DisplayTitleMessage from "../components/atoms/DisplayTitleMessage/DisplayTitleMessage";
import NavBar from "../components/molecules/NavBar/NavBar";
import { sanitizeInput } from "@/data/utils/utils";
import { channelsWithAllAsOption } from "@/data/utils/data";
import { useNavigate } from "react-router";
import SearchBarNew from "../components/molecules/SearchBarNew/SearchBarNew";
import { motion } from "framer-motion";

const SearchPage = () => {
	const navigate = useNavigate();

	const [loading, setLoading] = useState(false);
	const [networkError, setNetworkError] = useState(false);
	const [searchTerm, setSearchTerm] = useState("");
	const [selectedChannel, setSelectedChannel] = useState(
		channelsWithAllAsOption[0]
	);
	const [searchResult, setSearchResult] = useState();
	const [autoCompleteData, setAutoCompleteData] = useState([]);

	const runSearch = (selectedChannel, searchTerm, limit) => {
		navigate(
			`/search?q=${encodeURIComponent(
				searchTerm
			)}&filter=${encodeURIComponent(selectedChannel)}`
		);
		setLoading(true);
		const channelKey =
			selectedChannel === "all-channels" ? "all" : selectedChannel;
		const url = `/api/v1/search?q=${encodeURIComponent(
			sanitizeInput(searchTerm),
		)}&channel_key=${encodeURIComponent(channelKey)}&limit=${limit}`;
		fetch(url)
			.then((res) => {
				if (!res.ok) throw new Error(`Search failed (${res.status})`);
				return res.json();
			})
			.then((data) => {
				setLoading(false);
				setNetworkError(false);
				setSearchResult(data.documents);
			})
			.catch((error) => {
				console.error(error);
				setNetworkError(true);
				setLoading(false);
			});
	};

	const runAutocomplete = (searchTerm, limit) => {
		if (!searchTerm.trim()) return;

		const url = `/api/v1/autocomplete?q=${encodeURIComponent(
			sanitizeInput(searchTerm),
		)}&limit=${limit}`;

		fetch(url)
			.then((res) => (res.ok ? res.json() : { documents: [] }))
			.then((data) => {
				setAutoCompleteData(data.documents || []);
			})
			.catch((error) => {
				console.error(error);
				setAutoCompleteData([]);
			});
	};

	useEffect(() => {
		const paramsNew = new Proxy(
			new URLSearchParams(window.location.search),
			{
				get: (searchParams, prop) => searchParams.get(prop),
			}
		);
		const searchQ = paramsNew.q;
		const slugFilter = paramsNew.filter;

		if (searchQ && slugFilter) {
			setSearchTerm(decodeURIComponent(searchQ));
			setSelectedChannel(
				channelsWithAllAsOption.find(
					(channel) => channel.slug === decodeURIComponent(slugFilter)
				)
			);
			runSearch(slugFilter, searchQ, 10);
		} else if (searchQ) {
			setSearchTerm(decodeURIComponent(searchQ));
			runSearch(
				selectedChannel.slug,
				decodeURIComponent(searchQ),
				10
			);
		} else if (slugFilter) {
			setSelectedChannel(
				channelsWithAllAsOption.find(
					(channel) => channel.slug === decodeURIComponent(slugFilter)
				)
			);
			// runSearch(slugFilter, '', 10);
		}
		document.title = "Search // rt-archive";
		//eslint-disable-next-line
	}, []);

	return (
		<>
			<NavBar
				title={"rt-archive / search"}
				previousLink={"/"}
				renderAdditionalMenu
				isLoading={loading}
			/>
			<motion.div
				initial={{ opacity: 0, y: -20 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: 0.5 }}
			>
				<SearchBarNew
					runSearch={runSearch}
					loading={loading}
					runAutocomplete={runAutocomplete}
					searchTerm={searchTerm}
					setSearchTerm={setSearchTerm}
					channelOptions={channelsWithAllAsOption}
					selectedChannel={selectedChannel}
					setSelectedChannel={setSelectedChannel}
					autoCompleteData={autoCompleteData}
					setAutoCompleteData={setAutoCompleteData}
				/>
			</motion.div>

			{/* TODO: fix mobile layout of skeleton and episode container */}
			<SearchResultContainer data={searchResult} loading={loading} />
			{searchResult?.length === 0 && (
				<DisplayTitleMessage message='No results found. Try again later.' />
			)}
			{networkError && (
				<DisplayTitleMessage message='Something went wrong. Try again later.' />
			)}
		</>
	);
};

export default SearchPage;
