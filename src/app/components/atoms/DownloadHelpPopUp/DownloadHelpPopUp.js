import { useState } from "react";
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from "@headlessui/react";
import { FaRegQuestionCircle } from "react-icons/fa";

const DownloadHelpPopUp = () => {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<>
			<button
				type='button'
				onClick={() => setIsOpen(true)}
				aria-label='Downloading help'
				className='button float-right text-color-primary'
			>
				<span className='text-sm font-normal italic ml-1'>
					<FaRegQuestionCircle style={{ display: "inline" }} />
				</span>
			</button>
			<Dialog
				open={isOpen}
				onClose={() => setIsOpen(false)}
				className='relative z-50'
			>
				<DialogBackdrop className='fixed inset-0 bg-black/50' />
				<div className='fixed inset-0 flex w-screen items-center justify-center p-4'>
					<DialogPanel className='max-w-lg w-full rounded-lg bg-color-primary text-color-primary border border-color-primary p-4 shadow-xl'>
						<DialogTitle className='text-xl font-black p-2'>
							Downloading from Archive.org
						</DialogTitle>
						<p>
							By clicking Copy All Archive.org Links, you will capture every{" "}
							<span className='italic text-pink-800 dark:text-pink-400'>
								archived
							</span>{" "}
							episode links found on this page, courtesy of archive.org{" "}
						</p>
						<br />
						<p>
							These links enable easy bulk downloading of episodes using tools
							like jDownloader and others for personal archival.
						</p>
					</DialogPanel>
				</div>
			</Dialog>
		</>
	);
};

export default DownloadHelpPopUp;
