// Real sport icons copied from the ZURUV mobile app (apps/mobile_app/assets/icons/sports).
import badminton from "../assets/sports/badminton.webp";
import tennis from "../assets/sports/tennis.webp";
import football from "../assets/sports/football.webp";
import cricket from "../assets/sports/cricket.webp";
import swimming from "../assets/sports/swimming.webp";
import yoga from "../assets/sports/yoga.webp";

export type Sport = { name: string; icon: string };

export const sports: Sport[] = [
  { name: "Badminton", icon: badminton },
  { name: "Tennis", icon: tennis },
  { name: "Football", icon: football },
  { name: "Cricket", icon: cricket },
  { name: "Swimming", icon: swimming },
  { name: "Yoga", icon: yoga },
];
