export const SoundSource = [{
    path: `/sound/raw/alfredo_1.mp3`,
    title: "Alfredo"
}, {
    path: `/sound/raw/daddy_wants_some.mp3`,
    title: "Daddy wants some"
}, {
    path: `/sound/raw/im_over_here.mp3`,
    title: "I'm over here"
}, {
    path: `/sound/raw/mmmmmaybe.mp3`,
    title: "Mmmmmaybe"
}, {
    path: `/sound/raw/please_stop_2.mp3`,
    title: "Please. Stop."
}, {
    path: `/sound/raw/what.mp3`,
    title: "What"
}, {
    path: `/sound/raw/alfredo_2.mp3`,
    title: "Alfredo!"
}, {
    path: `/sound/raw/do_it.mp3`,
    title: "Do it!"
}, {
    path: `/sound/raw/im_right_here.mp3`,
    title: "I'm right here"
}, {
    path: `/sound/raw/no_1.mp3`,
    title: "No!"
}, {
    path: `/sound/raw/really_stop.mp3`,
    title: "Really, stop."
}, {
    path: `/sound/raw/yeah.mp3`,
    title: "Yeah"
}, {
    path: `/sound/raw/alfredo_3.mp3`,
    title: "Alfredo."
}, {
    path: `/sound/raw/dont_do_that.mp3`,
    title: "Don't do that"
}, {
    path: `/sound/raw/ive_got_meeting.mp3`,
    title: "I've got to go to a meeting"
}, {
    path: `/sound/raw/no_2.mp3`,
    title: "Nooo"
}, {
    path: `/sound/raw/stahahahhhp.mp3`,
    title: "Stahahahhhp"
}, {
    path: `/sound/raw/yeah_baybee.mp3`,
    title: "Yeah Baybeeee"
}, {
    path: `/sound/raw/are_you_kidding_me.mp3`,
    title: "Are you kidding me?"
}, {
    path: `/sound/raw/listen_ive_got_meeting.mp3`,
    title: "Listen, I've got a meeting"
}, {
    path: `/sound/raw/no_3.mp3`,
    title: "NOOO!"
}, {
    path: `/sound/raw/stahhhp.mp3`,
    title: "Stahhhp"
}, {
    path: `/sound/raw/yeahhh_baybee.mp3`,
    title: "Yeahhh Baybeeee"
}, {
    path: `/sound/raw/are_you_kidding_me_2.mp3`,
    title: "Are you kidding me?!"
}, {
    path: `/sound/raw/i_dont_know_1.mp3`,
    title: "I don't know"
}, {
    path: `/sound/raw/maybe.mp3`,
    title: "Maybe"
}, {
    path: `/sound/raw/no_singing.mp3`,
    title: "No singing!"
}, {
    path: `/sound/raw/stahhhp_yell.mp3`,
    title: "STAHHHP!"
}, {
    path: `/sound/raw/yes.mp3`,
    title: "Yes"
}, {
    path: `/sound/raw/big_dog.mp3`,
    title: "Big Dogs gotta eat"
}, {
    path: `/sound/raw/i_dont_know_2.mp3`,
    title: "I DON'T know"
}, {
    path: `/sound/raw/mmaybe.mp3`,
    title: "Mmmaybe"
}, {
    path: `/sound/raw/please_stop_1.mp3`,
    title: "Please stop"
}, {
    path: `/sound/raw/stop_singing.mp3`,
    title: "Stop singing"
}]

const sortedSoundSource = [...SoundSource];
sortedSoundSource.sort((a, b) => a.title.localeCompare(b.title));
export { sortedSoundSource }
