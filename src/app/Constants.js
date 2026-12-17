const prod = {
	url: {
		API_URL: "https://api.rtarchive.xyz",
		BASE_URL: "https://rtarchive.xyz",
	},
};
const dev = {
	url: {
		API_URL: "https://api.rtarchive.xyz",
		BASE_URL: "http://localhost:3000",
	},
};
export const config = import.meta.env?.DEV ? dev : prod;
