import type { City } from "./types";

// One or more monitoring cities for every State and Union Territory of India.
// Coordinates are city centre approximations. Open-Meteo snaps to the nearest model grid cell.
export const CITIES: City[] = [
  { id: "delhi", name: "Delhi", state: "Delhi", stateCode: "IN-DL", lat: 28.6139, lon: 77.209 },
  { id: "mumbai", name: "Mumbai", state: "Maharashtra", stateCode: "IN-MH", lat: 19.076, lon: 72.8777 },
  { id: "kolkata", name: "Kolkata", state: "West Bengal", stateCode: "IN-WB", lat: 22.5726, lon: 88.3639 },
  { id: "chennai", name: "Chennai", state: "Tamil Nadu", stateCode: "IN-TN", lat: 13.0827, lon: 80.2707 },
  { id: "bengaluru", name: "Bengaluru", state: "Karnataka", stateCode: "IN-KA", lat: 12.9716, lon: 77.5946 },
  { id: "hyderabad", name: "Hyderabad", state: "Telangana", stateCode: "IN-TG", lat: 17.385, lon: 78.4867 },
  { id: "ahmedabad", name: "Ahmedabad", state: "Gujarat", stateCode: "IN-GJ", lat: 23.0225, lon: 72.5714 },
  { id: "surat", name: "Surat", state: "Gujarat", stateCode: "IN-GJ", lat: 21.1702, lon: 72.8311 },
  { id: "rajkot", name: "Rajkot", state: "Gujarat", stateCode: "IN-GJ", lat: 22.3039, lon: 70.8022 },
  { id: "bhuj", name: "Bhuj", state: "Gujarat", stateCode: "IN-GJ", lat: 23.242, lon: 69.6669 },
  { id: "pune", name: "Pune", state: "Maharashtra", stateCode: "IN-MH", lat: 18.5204, lon: 73.8567 },
  { id: "nagpur", name: "Nagpur", state: "Maharashtra", stateCode: "IN-MH", lat: 21.1458, lon: 79.0882 },
  { id: "jaipur", name: "Jaipur", state: "Rajasthan", stateCode: "IN-RJ", lat: 26.9124, lon: 75.7873 },
  { id: "jodhpur", name: "Jodhpur", state: "Rajasthan", stateCode: "IN-RJ", lat: 26.2389, lon: 73.0243 },
  { id: "jaisalmer", name: "Jaisalmer", state: "Rajasthan", stateCode: "IN-RJ", lat: 26.9157, lon: 70.9083 },
  { id: "lucknow", name: "Lucknow", state: "Uttar Pradesh", stateCode: "IN-UP", lat: 26.8467, lon: 80.9462 },
  { id: "varanasi", name: "Varanasi", state: "Uttar Pradesh", stateCode: "IN-UP", lat: 25.3176, lon: 82.9739 },
  { id: "patna", name: "Patna", state: "Bihar", stateCode: "IN-BR", lat: 25.5941, lon: 85.1376 },
  { id: "bhopal", name: "Bhopal", state: "Madhya Pradesh", stateCode: "IN-MP", lat: 23.2599, lon: 77.4126 },
  { id: "indore", name: "Indore", state: "Madhya Pradesh", stateCode: "IN-MP", lat: 22.7196, lon: 75.8577 },
  { id: "jabalpur", name: "Jabalpur", state: "Madhya Pradesh", stateCode: "IN-MP", lat: 23.1815, lon: 79.9864 },
  { id: "raipur", name: "Raipur", state: "Chhattisgarh", stateCode: "IN-CT", lat: 21.2514, lon: 81.6296 },
  { id: "ranchi", name: "Ranchi", state: "Jharkhand", stateCode: "IN-JH", lat: 23.3441, lon: 85.3096 },
  { id: "bhubaneswar", name: "Bhubaneswar", state: "Odisha", stateCode: "IN-OD", lat: 20.2961, lon: 85.8245 },
  { id: "guwahati", name: "Guwahati", state: "Assam", stateCode: "IN-AS", lat: 26.1445, lon: 91.7362 },
  { id: "shillong", name: "Shillong", state: "Meghalaya", stateCode: "IN-ML", lat: 25.5788, lon: 91.8933 },
  { id: "imphal", name: "Imphal", state: "Manipur", stateCode: "IN-MN", lat: 24.817, lon: 93.9368 },
  { id: "aizawl", name: "Aizawl", state: "Mizoram", stateCode: "IN-MZ", lat: 23.7271, lon: 92.7176 },
  { id: "agartala", name: "Agartala", state: "Tripura", stateCode: "IN-TR", lat: 23.8315, lon: 91.2868 },
  { id: "kohima", name: "Kohima", state: "Nagaland", stateCode: "IN-NL", lat: 25.6751, lon: 94.1086 },
  { id: "itanagar", name: "Itanagar", state: "Arunachal Pradesh", stateCode: "IN-AR", lat: 27.0844, lon: 93.6053 },
  { id: "gangtok", name: "Gangtok", state: "Sikkim", stateCode: "IN-SK", lat: 27.3389, lon: 88.6065 },
  { id: "shimla", name: "Shimla", state: "Himachal Pradesh", stateCode: "IN-HP", lat: 31.1048, lon: 77.1734 },
  { id: "dehradun", name: "Dehradun", state: "Uttarakhand", stateCode: "IN-UT", lat: 30.3165, lon: 78.0322 },
  { id: "srinagar", name: "Srinagar", state: "Jammu and Kashmir", stateCode: "IN-JK", lat: 34.0837, lon: 74.7973 },
  { id: "jammu", name: "Jammu", state: "Jammu and Kashmir", stateCode: "IN-JK", lat: 32.7266, lon: 74.857 },
  { id: "leh", name: "Leh", state: "Ladakh", stateCode: "IN-LA", lat: 34.1526, lon: 77.5771 },
  { id: "chandigarh", name: "Chandigarh", state: "Chandigarh", stateCode: "IN-CH", lat: 30.7333, lon: 76.7794 },
  { id: "amritsar", name: "Amritsar", state: "Punjab", stateCode: "IN-PB", lat: 31.634, lon: 74.8723 },
  { id: "gurugram", name: "Gurugram", state: "Haryana", stateCode: "IN-HR", lat: 28.4595, lon: 77.0266 },
  { id: "visakhapatnam", name: "Visakhapatnam", state: "Andhra Pradesh", stateCode: "IN-AP", lat: 17.6868, lon: 83.2185 },
  { id: "vijayawada", name: "Vijayawada", state: "Andhra Pradesh", stateCode: "IN-AP", lat: 16.5062, lon: 80.648 },
  { id: "kochi", name: "Kochi", state: "Kerala", stateCode: "IN-KL", lat: 9.9312, lon: 76.2673 },
  { id: "thiruvananthapuram", name: "Thiruvananthapuram", state: "Kerala", stateCode: "IN-KL", lat: 8.5241, lon: 76.9366 },
  { id: "panaji", name: "Panaji", state: "Goa", stateCode: "IN-GA", lat: 15.4909, lon: 73.8278 },
  { id: "puducherry", name: "Puducherry", state: "Puducherry", stateCode: "IN-PY", lat: 11.9416, lon: 79.8083 },
  { id: "portblair", name: "Port Blair", state: "Andaman and Nicobar Islands", stateCode: "IN-AN", lat: 11.6234, lon: 92.7265 },
  { id: "kavaratti", name: "Kavaratti", state: "Lakshadweep", stateCode: "IN-LD", lat: 10.5669, lon: 72.642 },
  { id: "silvassa", name: "Silvassa", state: "Dadra and Nagar Haveli and Daman and Diu", stateCode: "IN-DH", lat: 20.2738, lon: 73.0167 },
  { id: "madurai", name: "Madurai", state: "Tamil Nadu", stateCode: "IN-TN", lat: 9.9252, lon: 78.1198 },
  { id: "coimbatore", name: "Coimbatore", state: "Tamil Nadu", stateCode: "IN-TN", lat: 11.0168, lon: 76.9558 },
  { id: "ludhiana", name: "Ludhiana", state: "Punjab", stateCode: "IN-PB", lat: 30.901, lon: 75.8573 },
];

export const STATE_NAMES: Record<string, string> = Object.fromEntries(
  CITIES.map((c) => [c.stateCode, c.state]),
);

export function getCity(id: string): City | undefined {
  return CITIES.find((c) => c.id === id);
}
