import os
import requests
from dotenv import load_dotenv

load_dotenv()

def estimate_calories(food_name: str, weight_g: int = 100) -> dict:
    """
    Estimate calories using USDA nutrition database.
    Inputs: food name, weight in grams
    Output: dict with calories, protein, carbs, fat
    """
    print(f"[Tool: calorie_estimator] Searching USDA DB for {weight_g}g of {food_name}")
    api_key = os.getenv("USDA_API_KEY")
    if not api_key:
        return {"error": "USDA not configured"}
    try:
        response = requests.get("https://api.nal.usda.gov/fdc/v1/foods/search",
                                params={"query":food_name, "pageSize":1},
                                headers={"X-Api-Key":api_key}, timeout=10)
        response.raise_for_status()
        nutrients = response.json()["foods"][0]["foodNutrients"]
        def scaled(label, unit, default=0):
            for item in nutrients:
                if label in item["nutrientName"].lower() and item["unitName"].lower() == unit:
                    return round(float(item["value"]) * weight_g / 100)
            return default
        energy = scaled("energy","kcal",None)
        if energy is None:
            return {"error":"Energy unavailable"}
        return {"calories":energy, "protein":scaled("protein","g"),
                "carbs":scaled("carbohydrate","g"),"fat":scaled("total lipid","g")}
    except (requests.RequestException, ValueError, KeyError, IndexError, TypeError):
        return {"error":"USDA unavailable or no result"}
