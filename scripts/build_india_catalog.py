import json
import math
import re
import zipfile
from pathlib import Path

ZIP_PATH = Path("scripts/data_tmp/cities15000.zip")
OUT_PATH = Path("src/data/india_destinations_catalog.json")

# GeoNames admin1 codes for India -> readable state/UT names + region
ADMIN1_MAP = {
    "01": ("Andaman and Nicobar", "South"),
    "02": ("Andhra Pradesh", "South"),
    "03": ("Assam", "Northeast"),
    "05": ("Chandigarh", "North"),
    "06": ("Dadra and Nagar Haveli", "West"),
    "07": ("Delhi", "North"),
    "09": ("Gujarat", "West"),
    "10": ("Haryana", "North"),
    "11": ("Himachal Pradesh", "North"),
    "12": ("Jammu and Kashmir", "North"),
    "13": ("Kerala", "South"),
    "14": ("Lakshadweep", "South"),
    "16": ("Maharashtra", "West"),
    "17": ("Manipur", "Northeast"),
    "18": ("Meghalaya", "Northeast"),
    "19": ("Karnataka", "South"),
    "20": ("Nagaland", "Northeast"),
    "21": ("Odisha", "East"),
    "22": ("Puducherry", "South"),
    "23": ("Punjab", "North"),
    "24": ("Rajasthan", "West"),
    "25": ("Tamil Nadu", "South"),
    "26": ("Tripura", "Northeast"),
    "28": ("West Bengal", "East"),
    "29": ("Sikkim", "Northeast"),
    "30": ("Arunachal Pradesh", "Northeast"),
    "31": ("Mizoram", "Northeast"),
    "32": ("Daman and Diu", "West"),
    "33": ("Goa", "West"),
    "34": ("Bihar", "East"),
    "35": ("Madhya Pradesh", "Central"),
    "36": ("Uttar Pradesh", "North"),
    "37": ("Chhattisgarh", "Central"),
    "38": ("Jharkhand", "East"),
    "39": ("Uttarakhand", "North"),
    "40": ("Telangana", "South"),
    "41": ("Ladakh", "North"),
}

# Simplified real coastline points around India (lat, lon) to detect genuine coastal proximity
COASTLINE_POINTS = [
    (22.8, 69.0), (22.3, 69.1), (21.6, 69.6), (20.9, 70.4), (20.7, 71.0), (21.7, 72.2),
    (21.2, 72.7), (20.4, 72.8), (19.1, 72.8), (18.6, 72.9), (17.9, 73.0), (17.0, 73.3),
    (16.0, 73.5), (15.5, 73.8), (15.0, 74.0), (14.5, 74.3), (13.9, 74.6), (13.3, 74.7),
    (12.9, 74.8), (12.0, 75.2), (11.2, 75.8), (10.5, 76.1), (9.9, 76.2), (9.5, 76.3),
    (8.7, 76.7), (8.1, 77.5), (8.8, 78.2), (9.3, 79.3), (10.3, 79.8), (11.1, 79.8),
    (11.9, 79.8), (12.6, 80.2), (13.1, 80.3), (14.4, 80.1), (15.5, 80.2), (16.2, 81.2),
    (17.0, 82.2), (17.7, 83.3), (18.3, 84.1), (19.3, 85.0), (19.8, 85.8), (20.3, 86.7),
    (21.5, 87.0), (21.6, 87.6), (21.7, 88.1), (11.7, 92.7), (12.0, 93.0), (10.6, 72.6),
]

def haversine_km(lat1, lon1, lat2, lon2):
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlon / 2) ** 2
    )
    return 2 * R * math.asin(math.sqrt(a))

def min_coast_km(lat, lon):
    return min(haversine_km(lat, lon, clat, clon) for clat, clon in COASTLINE_POINTS)

def slugify(name):
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s[:40]

def get_elevation_band(elev):
    if elev >= 2000:
        return "Alpine"
    if elev >= 800:
        return "Mountain"
    if elev >= 250:
        return "Foothills"
    return "Lowland"

def get_climate_zone(lat, lon, elev, state):
    if elev >= 2000:
        return "Alpine"
    if state in ("Rajasthan", "Gujarat") and lon < 74.5 and elev < 400:
        return "Arid"
    if elev >= 900:
        return "Temperate"
    if lat < 19.5:
        return "Tropical"
    return "Subtropical"

def get_landscape(terrain):
    return {
        "Beach": "Coastal",
        "Hill": "Mountain / Valley",
        "Heritage": "Historic / Cultural",
        "Nature": "Forest / Highlands",
        "City": "Urban",
    }[terrain]

def get_price_band(price):
    if price < 3500:
        return ("Budget", "Under ₹3.5k/nt")
    if price <= 5500:
        return ("Mid-Range", "₹3.5k–₹5.5k/nt")
    return ("Premium", "₹5.5k+/nt")

# Curated high-priority Indian tourist destinations (ensures famous spots <15k pop are included & accurately tagged)
CURATED = [
    # Beaches & Coastal
    ("Goa", "Goa", "West", 15.2993, 74.1240, 10, "Beach", True, 4200),
    ("Gokarna", "Karnataka", "South", 14.5479, 74.3188, 12, "Beach", True, 2800),
    ("Varkala", "Kerala", "South", 8.7379, 76.7163, 25, "Beach", True, 3200),
    ("Kovalam", "Kerala", "South", 8.4004, 76.9787, 15, "Beach", True, 4100),
    ("Alibaug", "Maharashtra", "West", 18.6414, 72.8722, 10, "Beach", True, 4800),
    ("Tarkarli", "Maharashtra", "West", 16.0170, 73.4950, 8, "Beach", True, 2600),
    ("Diu", "Daman and Diu", "West", 20.7144, 70.9874, 12, "Beach", True, 3100),
    ("Pondicherry", "Puducherry", "South", 11.9416, 79.8083, 10, "Beach", True, 3900),
    ("Mahabalipuram", "Tamil Nadu", "South", 12.6208, 80.1945, 12, "Beach", True, 3800),
    ("Havelock Island", "Andaman and Nicobar", "South", 11.9761, 92.9876, 15, "Beach", True, 6400),
    ("Neil Island", "Andaman and Nicobar", "South", 11.8325, 93.0442, 12, "Beach", True, 4900),
    ("Port Blair", "Andaman and Nicobar", "South", 11.6234, 92.7265, 25, "Beach", True, 4600),
    ("Puri", "Odisha", "East", 19.8135, 85.8312, 8, "Beach", True, 2900),
    ("Mandarmani", "West Bengal", "East", 21.6632, 87.6946, 5, "Beach", True, 3200),
    ("Digha", "West Bengal", "East", 21.6266, 87.5074, 6, "Beach", True, 2400),
    ("Ganpatipule", "Maharashtra", "West", 17.1450, 73.2683, 10, "Beach", True, 3100),
    ("Murudeshwar", "Karnataka", "South", 14.0940, 74.4849, 10, "Beach", True, 2900),
    ("Karwar", "Karnataka", "South", 14.8185, 74.1416, 12, "Beach", True, 2700),
    ("Kanyakumari", "Tamil Nadu", "South", 8.0883, 77.5385, 15, "Beach", True, 2600),
    ("Rameshwaram", "Tamil Nadu", "South", 9.2876, 79.3129, 10, "Beach", True, 2500),
    ("Dhanushkodi", "Tamil Nadu", "South", 9.1806, 79.4191, 5, "Beach", True, 2300),
    ("Bekal", "Kerala", "South", 12.3929, 75.0334, 14, "Beach", True, 5200),
    ("Mararikulam", "Kerala", "South", 9.6004, 76.2983, 6, "Beach", True, 5800),
    ("Cherai", "Kerala", "South", 10.1416, 76.1783, 5, "Beach", True, 3400),
    ("Gopalpur", "Odisha", "East", 19.2610, 84.9060, 12, "Beach", True, 3600),
    ("Agatti Island", "Lakshadweep", "South", 10.8586, 72.1945, 5, "Beach", True, 6800),
    ("Kavaratti", "Lakshadweep", "South", 10.5669, 72.6420, 5, "Beach", True, 6500),
    ("Palolem", "Goa", "West", 15.0100, 74.0232, 8, "Beach", True, 4400),
    ("Arambol", "Goa", "West", 15.6869, 73.7049, 8, "Beach", True, 3300),
    ("Mandvi", "Gujarat", "West", 22.8328, 69.3524, 10, "Beach", True, 3100),
    ("Daman", "Daman and Diu", "West", 20.3974, 72.8328, 10, "Beach", True, 3200),
    ("Ratnagiri", "Maharashtra", "West", 16.9902, 73.3120, 20, "Beach", True, 2700),
    ("Malvan", "Maharashtra", "West", 16.0604, 73.4659, 10, "Beach", True, 2500),
    ("Udupi", "Karnataka", "South", 13.3409, 74.7421, 25, "Beach", True, 2900),
    ("Kundapura", "Karnataka", "South", 13.6213, 74.6914, 15, "Beach", True, 2600),
    # Hill Stations & Alpine
    ("Manali", "Himachal Pradesh", "North", 32.2432, 77.1892, 2050, "Hill", True, 3400),
    ("Shimla", "Himachal Pradesh", "North", 31.1048, 77.1734, 2276, "Hill", True, 4673),
    ("Kasol", "Himachal Pradesh", "North", 32.0099, 77.3149, 1580, "Hill", True, 2300),
    ("McLeod Ganj", "Himachal Pradesh", "North", 32.2426, 76.3213, 2082, "Hill", True, 3100),
    ("Dharamshala", "Himachal Pradesh", "North", 32.2190, 76.3234, 1457, "Hill", True, 3200),
    ("Dalhousie", "Himachal Pradesh", "North", 32.5387, 75.9710, 1970, "Hill", True, 3600),
    ("Kasauli", "Himachal Pradesh", "North", 30.9013, 76.9649, 1800, "Hill", True, 4400),
    ("Bir Billing", "Himachal Pradesh", "North", 32.0439, 76.7176, 1525, "Hill", True, 2400),
    ("Tirthan Valley", "Himachal Pradesh", "North", 31.6345, 77.3820, 1600, "Hill", True, 2900),
    ("Spiti Valley", "Himachal Pradesh", "North", 32.2461, 78.0349, 3800, "Hill", True, 2800),
    ("Leh", "Ladakh", "North", 34.1526, 77.5771, 3500, "Hill", True, 4600),
    ("Nubra Valley", "Ladakh", "North", 34.6863, 77.5673, 3048, "Hill", True, 4800),
    ("Gulmarg", "Jammu and Kashmir", "North", 34.0484, 74.3805, 2650, "Hill", True, 7200),
    ("Pahalgam", "Jammu and Kashmir", "North", 34.0161, 75.3150, 2200, "Hill", True, 4900),
    ("Srinagar", "Jammu and Kashmir", "North", 34.0837, 74.7973, 1585, "Hill", True, 4500),
    ("Sonamarg", "Jammu and Kashmir", "North", 34.3033, 75.2913, 2730, "Hill", True, 4200),
    ("Mussoorie", "Uttarakhand", "North", 30.4598, 78.0644, 2005, "Hill", True, 4700),
    ("Nainital", "Uttarakhand", "North", 29.3919, 79.4542, 2084, "Hill", True, 4100),
    ("Auli", "Uttarakhand", "North", 30.5280, 79.5662, 2800, "Hill", True, 5600),
    ("Ranikhet", "Uttarakhand", "North", 29.6434, 79.4322, 1869, "Hill", True, 3500),
    ("Almora", "Uttarakhand", "North", 29.5971, 79.6591, 1638, "Hill", True, 2900),
    ("Bhimtal", "Uttarakhand", "North", 29.3446, 79.5582, 1370, "Hill", True, 3600),
    ("Lansdowne", "Uttarakhand", "North", 29.8377, 78.6871, 1780, "Hill", True, 3200),
    ("Munsiyari", "Uttarakhand", "North", 30.0668, 80.2375, 2200, "Hill", True, 2700),
    ("Chopta", "Uttarakhand", "North", 30.4858, 79.2225, 2680, "Hill", True, 2400),
    ("Mukteshwar", "Uttarakhand", "North", 29.4721, 79.6479, 2171, "Hill", True, 4200),
    ("Ooty", "Tamil Nadu", "South", 11.4102, 76.6950, 2240, "Hill", True, 3800),
    ("Coonoor", "Tamil Nadu", "South", 11.3530, 76.7959, 1850, "Hill", True, 4300),
    ("Kodaikanal", "Tamil Nadu", "South", 10.2381, 77.4892, 2133, "Hill", True, 3700),
    ("Yercaud", "Tamil Nadu", "South", 11.7753, 78.2093, 1515, "Hill", True, 3000),
    ("Yelagiri", "Tamil Nadu", "South", 12.5835, 78.6345, 1110, "Hill", True, 2600),
    ("Munnar", "Kerala", "South", 10.0889, 77.0595, 1532, "Hill", True, 4200),
    ("Wayanad", "Kerala", "South", 11.6854, 76.1320, 900, "Nature", True, 3900),
    ("Thekkady", "Kerala", "South", 9.6031, 77.1615, 920, "Nature", True, 3600),
    ("Vagamon", "Kerala", "South", 9.6862, 76.9052, 1100, "Hill", True, 3100),
    ("Coorg", "Karnataka", "South", 12.3375, 75.8069, 1150, "Nature", True, 3900),
    ("Chikmagalur", "Karnataka", "South", 13.3161, 75.7720, 1090, "Hill", True, 3600),
    ("Sakleshpur", "Karnataka", "South", 12.9442, 75.7866, 956, "Nature", True, 3400),
    ("Lonavala", "Maharashtra", "West", 18.7546, 73.4062, 624, "Hill", True, 4400),
    ("Mahabaleshwar", "Maharashtra", "West", 17.9237, 73.6586, 1353, "Hill", True, 4800),
    ("Matheran", "Maharashtra", "West", 18.9866, 73.2679, 800, "Hill", True, 3800),
    ("Panchgani", "Maharashtra", "West", 17.9237, 73.8007, 1293, "Hill", True, 4200),
    ("Mount Abu", "Rajasthan", "West", 24.5926, 72.7156, 1220, "Hill", True, 3500),
    ("Darjeeling", "West Bengal", "East", 27.0410, 88.2663, 2042, "Hill", True, 3700),
    ("Kalimpong", "West Bengal", "East", 27.0594, 88.4695, 1250, "Hill", True, 3200),
    ("Gangtok", "Sikkim", "Northeast", 27.3389, 88.6065, 1650, "Hill", True, 3600),
    ("Pelling", "Sikkim", "Northeast", 27.3198, 88.2392, 2150, "Hill", True, 3300),
    ("Lachung", "Sikkim", "Northeast", 27.6891, 88.7430, 2700, "Hill", True, 3900),
    ("Shillong", "Meghalaya", "Northeast", 25.5788, 91.8933, 1525, "Hill", True, 3400),
    ("Cherrapunji", "Meghalaya", "Northeast", 25.2702, 91.7323, 1484, "Nature", True, 3200),
    ("Dawki", "Meghalaya", "Northeast", 25.1846, 92.0185, 180, "Nature", True, 2500),
    ("Tawang", "Arunachal Pradesh", "Northeast", 27.5861, 91.8594, 3048, "Hill", True, 3100),
    ("Ziro", "Arunachal Pradesh", "Northeast", 27.5449, 93.8197, 1500, "Nature", True, 2600),
    ("Araku Valley", "Andhra Pradesh", "South", 18.3273, 82.8775, 911, "Hill", True, 2800),
    ("Saputara", "Gujarat", "West", 20.5797, 73.7485, 875, "Hill", True, 3300),
    ("Pachmarhi", "Madhya Pradesh", "Central", 22.4674, 78.4346, 1067, "Hill", True, 3100),
    ("Daringbadi", "Odisha", "East", 19.9036, 84.1322, 915, "Hill", True, 2200),
    # Nature, Backwaters & Wildlife
    ("Allepy", "Kerala", "South", 9.4981, 76.3388, 5, "Nature", True, 6100),
    ("Kumarakom", "Kerala", "South", 9.6175, 76.4301, 5, "Nature", True, 6600),
    ("Rishikesh", "Uttarakhand", "North", 30.0869, 78.2676, 372, "Nature", True, 2900),
    ("Jim Corbett", "Uttarakhand", "North", 29.5300, 78.7747, 450, "Nature", True, 5400),
    ("Kabini", "Karnataka", "South", 11.9333, 76.2500, 750, "Nature", True, 7800),
    ("Bandipur", "Karnataka", "South", 11.6667, 76.6333, 1000, "Nature", True, 5900),
    ("Ranthambore", "Rajasthan", "West", 26.0173, 76.5026, 260, "Nature", True, 6200),
    ("Kaziranga", "Assam", "Northeast", 26.5775, 93.1711, 80, "Nature", True, 4300),
    ("Sundarbans", "West Bengal", "East", 21.9497, 89.1833, 4, "Nature", True, 3200),
    ("Kanha", "Madhya Pradesh", "Central", 22.3345, 80.6115, 600, "Nature", True, 5800),
    ("Bandhavgarh", "Madhya Pradesh", "Central", 23.7225, 81.0241, 440, "Nature", True, 6100),
    ("Pench", "Madhya Pradesh", "Central", 21.7500, 79.3167, 425, "Nature", True, 5400),
    ("Gir", "Gujarat", "West", 21.1243, 70.8242, 150, "Nature", True, 4700),
    ("Majuli", "Assam", "Northeast", 26.9500, 94.1667, 85, "Nature", True, 2100),
    ("Hogenakkal", "Tamil Nadu", "South", 12.1182, 77.7779, 250, "Nature", True, 2200),
    # Heritage & Cultural
    ("Jaipur", "Rajasthan", "West", 26.9124, 75.7873, 431, "Heritage", False, 3600),
    ("Udaipur", "Rajasthan", "West", 24.5854, 73.7125, 598, "Heritage", False, 5200),
    ("Jodhpur", "Rajasthan", "West", 26.2389, 73.0243, 231, "Heritage", False, 3900),
    ("Jaisalmer", "Rajasthan", "West", 26.9157, 70.9083, 225, "Heritage", True, 4100),
    ("Pushkar", "Rajasthan", "West", 26.4897, 74.5511, 510, "Heritage", True, 2900),
    ("Agra", "Uttar Pradesh", "North", 27.1767, 78.0081, 171, "Heritage", False, 3400),
    ("Varanasi", "Uttar Pradesh", "North", 25.3176, 82.9739, 81, "Heritage", False, 3200),
    ("Ayodhya", "Uttar Pradesh", "North", 26.7922, 82.1998, 93, "Heritage", False, 3100),
    ("Hampi", "Karnataka", "South", 15.3350, 76.4600, 467, "Heritage", True, 2800),
    ("Mysuru", "Karnataka", "South", 12.2958, 76.6394, 770, "Heritage", False, 3300),
    ("Badami", "Karnataka", "South", 15.9200, 75.6800, 586, "Heritage", True, 2400),
    ("Khajuraho", "Madhya Pradesh", "Central", 24.8318, 79.9199, 283, "Heritage", False, 3500),
    ("Orchha", "Madhya Pradesh", "Central", 25.3519, 78.6419, 232, "Heritage", False, 3200),
    ("Sanchi", "Madhya Pradesh", "Central", 23.4873, 77.7418, 434, "Heritage", False, 2600),
    ("Ujjain", "Madhya Pradesh", "Central", 23.1765, 75.7885, 494, "Heritage", False, 2700),
    ("Amritsar", "Punjab", "North", 31.6340, 74.8723, 234, "Heritage", False, 3100),
    ("Haridwar", "Uttarakhand", "North", 29.9457, 78.1642, 314, "Heritage", False, 2600),
    ("Madurai", "Tamil Nadu", "South", 9.9252, 78.1198, 134, "Heritage", False, 2800),
    ("Thanjavur", "Tamil Nadu", "South", 10.7870, 79.1378, 88, "Heritage", False, 2700),
    ("Chettinad", "Tamil Nadu", "South", 10.1753, 78.7810, 82, "Heritage", False, 4800),
    ("Ajanta Ellora", "Maharashtra", "West", 20.0258, 75.1780, 590, "Heritage", False, 3100),
    ("Konark", "Odisha", "East", 19.8876, 86.0945, 10, "Heritage", True, 2600),
    ("Bodh Gaya", "Bihar", "East", 24.6961, 84.9870, 113, "Heritage", False, 2500),
    ("Dwarka", "Gujarat", "West", 22.2442, 68.9685, 10, "Heritage", True, 2900),
    ("Somnath", "Gujarat", "West", 20.8880, 70.4012, 12, "Heritage", True, 2700),
    ("Rann of Kutch", "Gujarat", "West", 23.7337, 69.8597, 30, "Nature", True, 5600),
    ("Bikaner", "Rajasthan", "West", 28.0229, 73.3119, 242, "Heritage", False, 3200),
    ("Chittorgarh", "Rajasthan", "West", 24.8887, 74.6269, 394, "Heritage", False, 2600),
    ("Kumbhalgarh", "Rajasthan", "West", 25.1489, 73.5881, 1100, "Heritage", True, 4400),
    ("Shantiniketan", "West Bengal", "East", 23.6795, 87.6852, 56, "Heritage", False, 2700),
    # Major Cities
    ("Mumbai", "Maharashtra", "West", 19.0760, 72.8777, 14, "City", False, 6400),
    ("Delhi", "Delhi", "North", 28.6139, 77.2090, 216, "City", False, 5200),
    ("Bengaluru", "Karnataka", "South", 12.9716, 77.5946, 920, "City", False, 4900),
    ("Hyderabad", "Telangana", "South", 17.3850, 78.4867, 505, "City", False, 4200),
    ("Chennai", "Tamil Nadu", "South", 13.0827, 80.2707, 7, "City", False, 4100),
    ("Kolkata", "West Bengal", "East", 22.5726, 88.3639, 9, "City", False, 3800),
    ("Pune", "Maharashtra", "West", 18.5204, 73.8567, 560, "City", False, 3900),
    ("Ahmedabad", "Gujarat", "West", 23.0225, 72.5714, 53, "City", False, 3600),
    ("Kochi", "Kerala", "South", 9.9312, 76.2673, 4, "City", False, 4100),
    ("Chandigarh", "Chandigarh", "North", 30.7333, 76.7794, 321, "City", False, 4200),
    ("Indore", "Madhya Pradesh", "Central", 22.7196, 75.8577, 553, "City", False, 3100),
    ("Guwahati", "Assam", "Northeast", 26.1445, 91.7362, 55, "City", False, 3000),
    ("Bhubaneswar", "Odisha", "East", 20.2961, 85.8245, 45, "City", False, 3100),
    ("Lucknow", "Uttar Pradesh", "North", 26.8467, 80.9462, 123, "City", False, 3200),
    ("Coimbatore", "Tamil Nadu", "South", 11.0168, 76.9558, 411, "City", False, 2900),
    ("Visakhapatnam", "Andhra Pradesh", "South", 17.6868, 83.2185, 45, "Beach", True, 3500),
    ("Thiruvananthapuram", "Kerala", "South", 8.5241, 76.9366, 10, "City", False, 3400),
    ("Dehradun", "Uttarakhand", "North", 30.3165, 78.0322, 640, "Hill", True, 3500),
    ("Mangaluru", "Karnataka", "South", 12.9141, 74.8560, 22, "Beach", True, 3100),
    ("Surat", "Gujarat", "West", 21.1702, 72.8311, 13, "City", False, 2900),
    ("Nagpur", "Maharashtra", "West", 21.1458, 79.0882, 310, "City", False, 2800),
    ("Nashik", "Maharashtra", "West", 19.9975, 73.7898, 584, "Heritage", False, 3400),
]

def build_entry(name, state, region, lat, lon, elev, terrain, is_outdoor, est_price):
    coast_dist = min_coast_km(lat, lon)
    is_coastal = coast_dist <= 35 or terrain == "Beach"
    elev_band = get_elevation_band(elev)
    climate = get_climate_zone(lat, lon, elev, state)
    price_tier, price_band = get_price_band(est_price)
    return {
        "id": slugify(name),
        "name": name,
        "state": state,
        "countryCode": "IN",
        "region": region,
        "lat": round(lat, 4),
        "lon": round(lon, 4),
        "elevationM": int(elev),
        "elevationBand": elev_band,
        "isCoastal": is_coastal,
        "terrain": terrain,
        "landscape": get_landscape(terrain),
        "environment": "Outdoor" if is_outdoor else "Mixed / Urban",
        "climateZone": climate,
        "priceTier": price_tier,
        "estimatedMedianPrice": int(est_price),
        "priceBandLabel": price_band,
    }

def main():
    seen_ids = set()
    catalog = []

    # 1. Add all curated Indian tourist destinations first
    for row in CURATED:
        entry = build_entry(*row)
        if entry["id"] not in seen_ids:
            seen_ids.add(entry["id"])
            catalog.append(entry)

    # 2. Fill up to exactly 1,000 using real Indian places from GeoNames cities15000.zip
    geonames_rows = []
    with zipfile.ZipFile(ZIP_PATH) as zf:
        with zf.open("cities15000.txt") as f:
            for raw in f:
                parts = raw.decode("utf-8", errors="ignore").rstrip("\n").split("\t")
                if len(parts) < 17 or parts[8] != "IN":
                    continue
                name = parts[2].strip() or parts[1].strip()
                if not name or not re.match(r"^[A-Za-z]", name):
                    continue
                lat = float(parts[4])
                lon = float(parts[5])
                admin1 = parts[10]
                pop = int(parts[14] or 0)
                elev_raw = parts[15] or parts[16] or "0"
                try:
                    elev = int(float(elev_raw))
                    if elev < 0 or elev > 6000:
                        elev = 0
                except ValueError:
                    elev = 0
                state, region = ADMIN1_MAP.get(admin1, ("India", "Central"))
                geonames_rows.append((pop, name, state, region, lat, lon, elev))

    # Sort GeoNames by population descending so major real hubs come first,
    # while prioritizing hill/coastal/northeast states for better travel diversity
    def score_row(r):
        pop, _name, state, region, lat, lon, elev = r
        bonus = 1.0
        if elev >= 800:
            bonus *= 3.5
        if min_coast_km(lat, lon) <= 30:
            bonus *= 2.5
        if state in ("Goa", "Kerala", "Himachal Pradesh", "Uttarakhand", "Rajasthan", "Sikkim", "Meghalaya", "Ladakh", "Jammu and Kashmir", "Andaman and Nicobar", "Arunachal Pradesh"):
            bonus *= 2.2
        return pop * bonus

    geonames_rows.sort(key=score_row, reverse=True)

    for pop, name, state, region, lat, lon, elev in geonames_rows:
        if len(catalog) >= 1000:
            break
        sid = slugify(name)
        if not sid or sid in seen_ids:
            continue
        coast_dist = min_coast_km(lat, lon)
        if elev >= 900:
            terrain = "Hill"
            is_outdoor = True
        elif coast_dist <= 22 and pop < 400000:
            terrain = "Beach"
            is_outdoor = True
        elif state in ("Rajasthan", "Madhya Pradesh", "Odisha", "Bihar") and pop < 300000:
            terrain = "Heritage"
            is_outdoor = False
        elif elev >= 450 and pop < 200000:
            terrain = "Nature"
            is_outdoor = True
        else:
            terrain = "City"
            is_outdoor = False

        # Realistic economic estimate based on terrain + population tier + state
        if pop >= 2000000:
            est_price = 4200
        elif pop >= 500000:
            est_price = 3100
        elif terrain in ("Hill", "Beach"):
            est_price = 3300 if state in ("Goa", "Kerala", "Himachal Pradesh", "Uttarakhand", "Maharashtra") else 2600
        elif terrain == "Nature":
            est_price = 3100
        elif terrain == "Heritage":
            est_price = 2800
        else:
            est_price = 2200

        seen_ids.add(sid)
        catalog.append(build_entry(name, state, region, lat, lon, elev, terrain, is_outdoor, est_price))

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(catalog, indent=0), encoding="utf-8")

    from collections import Counter
    print(f"Generated {len(catalog)} Indian destinations -> {OUT_PATH} ({OUT_PATH.stat().st_size // 1024} KB)")
    print("By terrain:", dict(Counter(c["terrain"] for c in catalog)))
    print("By priceTier:", dict(Counter(c["priceTier"] for c in catalog)))
    print("By region:", dict(Counter(c["region"] for c in catalog)))

if __name__ == "__main__":
    main()
