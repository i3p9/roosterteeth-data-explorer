import { useEffect } from "react";
import { useNavigate } from "react-router";
import { createClient } from "../../utils/supabase/client";

export default function AuthCallbackPage() {
	const navigate = useNavigate();

	useEffect(() => {
		const run = async () => {
			const supabase = createClient();
			const params = new URLSearchParams(window.location.search);
			const code = params.get("code");
			const next = params.get("next") || "/";

			if (code) {
				try {
					await supabase.auth.exchangeCodeForSession(code);
				} catch (err) {
					console.error("OAuth code exchange failed:", err);
				}
			}
			navigate(next, { replace: true });
		};
		run();
	}, [navigate]);

	return (
		<div className='min-h-screen flex items-center justify-center text-color-primary'>
			Signing you in...
		</div>
	);
}
