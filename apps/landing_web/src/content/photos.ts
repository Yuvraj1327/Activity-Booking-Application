// Licensed photographs. Sources, licences and edits are recorded in ../../ATTRIBUTIONS.md.
import heroBadminton640 from "@/assets/photos/hero/hero-badminton-640.webp";
import heroBadminton960 from "@/assets/photos/hero/hero-badminton-960.webp";
import heroSwimming from "@/assets/photos/hero/hero-swimming.webp";
import heroGym from "@/assets/photos/hero/hero-gym.webp";
import gym from "@/assets/photos/sports/gym.webp";
import swimming from "@/assets/photos/sports/swimming.webp";
import badminton from "@/assets/photos/sports/badminton.webp";
import cricket from "@/assets/photos/sports/cricket.webp";
import yoga from "@/assets/photos/sports/yoga.webp";
import tennis from "@/assets/photos/sports/tennis.webp";
import football from "@/assets/photos/sports/football.webp";
import pickleball from "@/assets/photos/sports/pickleball.webp";
import community from "@/assets/photos/lifestyle/community.webp";
import facility from "@/assets/photos/venues/facility.webp";

export const heroPhotos = {
  main: {
    src: heroBadminton960,
    srcSet: `${heroBadminton640} 640w, ${heroBadminton960} 960w`,
    alt: "Badminton player lunging for a shot on an indoor court",
  },
  side: [
    { label: "Gym", src: heroGym, alt: "Loaded barbell on a gym floor" },
    { label: "Swimming", src: heroSwimming, alt: "Swimmers racing in a lane pool" },
  ],
};

/** Only sports that exist in the app's category list (supabase/seed.sql). */
export const activities = [
  { name: "Gym", src: gym, alt: "Woman training on a cable machine in a gym" },
  { name: "Swimming", src: swimming, alt: "Swimmer doing breaststroke in a pool lane" },
  { name: "Badminton", src: badminton, alt: "Badminton player returning a shuttle" },
  { name: "Cricket", src: cricket, alt: "Players practising in a cricket net" },
  { name: "Yoga", src: yoga, alt: "Woman stretching on a mat in a yoga class" },
  { name: "Tennis", src: tennis, alt: "Clay tennis court seen through a fence" },
  { name: "Football", src: football, alt: "Footballer dribbling the ball during a match" },
  { name: "Pickleball", src: pickleball, alt: "Doubles game of pickleball on an outdoor court" },
];

export const communityPhoto = { src: community, alt: "Group fitness class training together" };
export const facilityPhoto = { src: facility, alt: "Equipped training studio with racks, mats and weights" };

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;
const bySa = { licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/" };
const by = { licence: "CC BY 2.0", licenceUrl: "https://creativecommons.org/licenses/by/2.0/" };

/** Photos whose licence requires a visible credit (CC BY / BY-SA). All are cropped and resized. */
export const photoCredits = [
  { subject: "Badminton (hero)", author: "Peter Saxon", source: commons("JessicaHopton.jpg"), ...bySa },
  { subject: "Badminton", author: "Peter Saxon", source: commons("EllenMahenthiralingam.jpg"), ...bySa },
  { subject: "Gym", author: "Shixart1985", source: commons("Woman_performing_strength_training_exercises_in_a_fitness_center.jpg"), ...by },
  { subject: "Training studio", author: "Nenad Stojkovic", source: commons("Tired_blonde_woman_in_the_gym._End_of_training.jpg"), ...by },
  { subject: "Cricket", author: "Acabashi", source: commons("Wanstead_%26_Snaresbrook_CC_cricket_nets,_Wanstead,_London_03.jpg"), ...bySa },
  { subject: "Football", author: "Dominic Nelson", source: commons("Kidsgrove_Athletic_v_Crewe_Alexandra_-_5_July_2025_-_Fin_Roberts_2.jpg"), ...bySa },
  { subject: "Pickleball", author: "TheVillagesFL", source: commons("Pickleball_Players.jpg"), ...bySa },
];
