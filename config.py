"""Edit this file to change target cities / categories."""

# name: (lat, lon, radius_km, tier)
CITIES = {
    # Tier 1 - Delhi NCR
    "Delhi":         (28.6139, 77.2090, 18, "Tier 1"),
    "Noida":         (28.5355, 77.3910, 10, "Tier 1"),
    "Greater Noida": (28.4744, 77.5040, 10, "Tier 1"),
    "Gurugram":      (28.4595, 77.0266, 12, "Tier 1"),
    "Faridabad":     (28.4089, 77.3178, 10, "Tier 1"),
    "Ghaziabad":     (28.6692, 77.4538, 10, "Tier 1"),
    # Tier 2 - around NCR
    "Meerut":        (28.9845, 77.7064, 9, "Tier 2"),
    "Agra":          (27.1767, 78.0081, 10, "Tier 2"),
    "Jaipur":        (26.9124, 75.7873, 14, "Tier 2"),
    "Chandigarh":    (30.7333, 76.7794, 10, "Tier 2"),
    "Dehradun":      (30.3165, 78.0322, 9, "Tier 2"),
    "Panipat":       (29.3909, 76.9635, 7, "Tier 2"),
    "Sonipat":       (28.9931, 77.0151, 6, "Tier 2"),
    "Rohtak":        (28.8955, 76.6066, 7, "Tier 2"),
    "Karnal":        (29.6857, 76.9905, 7, "Tier 2"),
    "Mathura":       (27.4924, 77.6737, 7, "Tier 2"),
    "Aligarh":       (27.8974, 78.0880, 7, "Tier 2"),
    "Alwar":         (27.5530, 76.6346, 6, "Tier 2"),
    "Ambala":        (30.3782, 76.7767, 7, "Tier 2"),
    "Hisar":         (29.1492, 75.7217, 7, "Tier 2"),
    "Moradabad":     (28.8386, 78.7733, 7, "Tier 2"),
    # Alwar district industrial belt near NCR (Bhiwadi / Tapukara / Tijara)
    "Bhiwadi":       (28.2104, 76.8606, 8, "Tier 2"),
    "Tapukara":      (28.0790, 76.8130, 6, "Tier 2"),
    "Tijara":        (27.9330, 76.8560, 7, "Tier 2"),
}

# Category label -> OpenStreetMap tag filters
OSM_CATEGORIES = {
    "Cafe":            [("amenity", "cafe")],
    "Restaurant":      [("amenity", "restaurant"), ("amenity", "fast_food")],
    "Bakery":          [("shop", "bakery"), ("shop", "confectionery")],
    "School":          [("amenity", "school"), ("amenity", "kindergarten")],
    "College/Coaching":[("amenity", "college"), ("amenity", "training"), ("office", "educational_institution")],
    "Clinic/Doctor":   [("amenity", "clinic"), ("amenity", "doctors"), ("amenity", "dentist"), ("healthcare", "physiotherapist")],
    "Pharmacy":        [("amenity", "pharmacy")],
    "Gym/Fitness":     [("leisure", "fitness_centre"), ("leisure", "sports_centre")],
    "Salon/Beauty":    [("shop", "beauty"), ("shop", "hairdresser")],
    "Hotel/Guest House":[("tourism", "hotel"), ("tourism", "guest_house"), ("tourism", "hostel")],
    "Real Estate":     [("office", "estate_agent")],
    "Retail Shop":     [("shop", "clothes"), ("shop", "jewelry"), ("shop", "optician"), ("shop", "mobile_phone"),
                        ("shop", "electronics"), ("shop", "furniture"), ("shop", "hardware"), ("shop", "shoes"),
                        ("shop", "gift"), ("shop", "stationery")],
    "Car/Bike Service":[("shop", "car_repair"), ("shop", "motorcycle"), ("shop", "car")],
}

# Used only if GOOGLE_API_KEY env var is set (Google Places API - New)
GOOGLE_QUERIES = [
    "school", "CBSE school", "public school", "play school", "coaching institute", "college",
    "cafe", "restaurant", "bakery", "clinic",
    "dentist", "gym", "salon", "hotel", "real estate agent", "boutique", "jewellery shop",
]

# --biz: businesses that need WhatsApp automation (~4 cities/day on the free quota)
GOOGLE_BIZ_QUERIES = [
    "clinic", "dentist", "diagnostic lab", "real estate agent", "salon", "gym", "hotel", "restaurant",
]

# --edu: only these (saves Google quota: ~5 cities/day instead of ~2)
GOOGLE_EDU_QUERIES = [
    "school", "CBSE school", "public school", "play school", "coaching institute", "coaching classes",
]
