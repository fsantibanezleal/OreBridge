"""Optional site measurement semantics. These definitions contain no observations."""

# Each row names a quantity at one asset boundary. A site must explicitly map it
# to an OPC UA node and declare its units and freshness policy.
SITE_TAGS = {
    "PIT": [("ore_rate", "Ore extraction rate", "Tasa de extracción de mineral", "t/h"),
            ("grade", "Extracted ore copper grade", "Ley de cobre del mineral extraído", "%")],
    "SHV": [("payload", "Shovel payload", "Carga útil de pala", "t"),
            ("cycle", "Shovel cycle duration", "Duración de ciclo de pala", "s")],
    "TRK": [("payload", "Truck payload", "Carga útil del camión", "t"),
            ("cycle", "Haul cycle duration", "Duración de ciclo de transporte", "s")],
    "ROM": [("inventory", "ROM stockpile inventory", "Inventario del acopio ROM", "t"),
            ("level", "ROM stockpile height", "Altura del acopio ROM", "m"),
            ("stack_grade", "Stacked parcel copper assay", "Ley de cobre del lote apilado", "%"),
            ("reclaim_grade", "Reclaimed parcel copper assay", "Ley de cobre del lote recuperado", "%")],
    "CV1": [("rate", "Belt ore rate", "Caudal de mineral en correa", "t/h"),
            ("power", "Belt drive power", "Potencia de correa", "kW")],
    "CR1": [("feed", "Primary crusher feed", "Alimentación al chancador primario", "t/h")],
    "SC1": [("feed", "Screen feed", "Alimentación al harnero", "t/h"),
            ("oversize", "Screen oversize rate", "Caudal de sobretamaño del harnero", "t/h"),
            ("undersize", "Screen undersize rate", "Caudal de bajotamaño del harnero", "t/h")],
    "CR2": [("feed", "Secondary crusher feed", "Alimentación al chancador secundario", "t/h"),
            ("product", "Secondary crusher product", "Producto del chancador secundario", "t/h"),
            ("power", "Secondary crusher power", "Potencia del chancador secundario", "kW"),
            ("p80", "Secondary crusher product P80", "P80 del producto secundario", "mm")],
    "BIN": [("inventory", "Mill feed bin inventory", "Inventario de tolva de molienda", "t")],
    "SAG": [("power", "SAG drive power", "Potencia del molino SAG", "kW"),
            ("dry_feed", "SAG dry-solids feed", "Alimentación de sólidos secos al SAG", "t/h"),
            ("speed", "SAG rotational speed", "Velocidad de giro SAG", "rpm"),
              ("fill", "SAG charge solid-area filling", "Llenado de área sólida de carga SAG", "%"),
            ("p80", "SAG product P80", "P80 del producto SAG", "mm")],
    "BAL": [("feed", "Ball mill feed", "Alimentación al molino de bolas", "t/h"),
            ("power", "Ball mill drive power", "Potencia del molino de bolas", "kW"),
            ("p80", "Ball mill product P80", "P80 del molino de bolas", "mm")],
    "PU1": [("flow", "Cyclone pump slurry flow", "Caudal de pulpa a ciclones", "m3/h"),
            ("pressure", "Cyclone pump discharge pressure", "Presión de descarga de bomba", "kPa"),
            ("power", "Cyclone pump power", "Potencia de bomba de ciclones", "kW")],
    "CY1": [("pressure", "Cyclone inlet pressure", "Presión de entrada a ciclones", "kPa"),
            ("overflow_p80", "Cyclone overflow P80", "P80 del rebalse de ciclones", "mm")],
    "FL1": [("feed_grade", "Rougher feed copper grade", "Ley de cobre de alimentación rougher", "%"),
            ("concentrate_grade", "Rougher concentrate copper grade", "Ley de cobre de concentrado rougher", "%"),
            ("air", "Rougher air flow", "Caudal de aire rougher", "m3/h"),
            ("froth", "Rougher froth depth", "Profundidad de espuma rougher", "m")],
    "FL2": [("feed", "Cleaner dry-solids feed", "Sólidos secos a limpieza", "t/h"),
            ("feed_grade", "Cleaner feed copper grade", "Ley de cobre de alimentación de limpieza", "%"),
            ("concentrate", "Cleaner concentrate dry solids", "Sólidos secos de concentrado de limpieza", "t/h"),
            ("tailings", "Cleaner tailings dry solids", "Sólidos secos de colas de limpieza", "t/h"),
            ("concentrate_grade", "Cleaner concentrate copper grade", "Ley de cobre del concentrado de limpieza", "%"),
            ("air", "Cleaner air flow", "Caudal de aire de limpieza", "m3/h")],
    "RGM": [("feed", "Regrind feed", "Alimentación a remolienda", "t/h"),
            ("power", "Regrind drive power", "Potencia de remolienda", "kW"),
            ("p80", "Regrind product P80", "P80 del producto de remolienda", "mm")],
    "CTH": [("feed_density", "Concentrate thickener feed density", "Densidad de alimentación al espesador de concentrado", "t/m3"),
            ("underflow_density", "Concentrate underflow density", "Densidad de descarga de concentrado", "t/m3"),
            ("overflow", "Concentrate thickener overflow", "Rebalse del espesador de concentrado", "m3/h")],
    "TTH": [("feed_density", "Tailings thickener feed density", "Densidad de alimentación al espesador de relaves", "t/m3"),
            ("underflow_density", "Tailings underflow density", "Densidad de descarga de relaves", "t/m3"),
            ("overflow", "Tailings thickener overflow", "Rebalse del espesador de relaves", "m3/h")],
    "FIL": [("feed", "Filter dry-solids feed", "Sólidos secos a filtración", "t/h"),
            ("moisture", "Filter cake moisture", "Humedad de torta", "%"),
            ("cycle", "Filter cycle duration", "Duración de ciclo de filtro", "s")],
    "CON": [("inventory", "Concentrate inventory", "Inventario de concentrado", "t")],
    "PU2": [("power", "Return water pump power", "Potencia de bomba de retorno", "kW"),
            ("pressure", "Return water discharge pressure", "Presión de descarga de agua recuperada", "kPa")],
    "PWT": [("level", "Process water tank level", "Nivel del estanque de agua de proceso", "m")],
    "MWT": [("level", "Make-up water tank level", "Nivel del estanque de reposición", "m")],
    "HEP": [("irrigation", "Heap irrigation flow", "Caudal de riego de pila", "m3/h"),
            ("acid", "Heap irrigation acid concentration", "Concentración de ácido de riego", "g/L")],
    "LCH": [("flow", "Leach solution flow", "Caudal de solución de lixiviación", "m3/h"),
            ("ph", "Leach solution pH", "pH de solución de lixiviación", "pH"),
            ("temperature", "Leach solution temperature", "Temperatura de lixiviación", "degC")],
    "PLS": [("level", "Pregnant solution pond level", "Nivel de piscina de solución rica", "m"),
            ("copper", "Pregnant solution copper concentration", "Concentración de cobre en solución rica", "g/L")],
    "SX1": [("aqueous", "SX aqueous flow", "Caudal acuoso de extracción", "m3/h"),
            ("organic", "SX organic flow", "Caudal orgánico de extracción", "m3/h"),
            ("copper", "SX aqueous outlet copper", "Cobre en salida acuosa de extracción", "g/L")],
    "SX2": [("electrolyte", "SX electrolyte flow", "Caudal de electrolito de extracción", "m3/h"),
            ("copper", "SX electrolyte copper", "Cobre en electrolito de extracción", "g/L"),
            ("acid", "SX electrolyte acid", "Ácido en electrolito de extracción", "g/L")],
    "EW1": [("current", "Electrowinning current", "Corriente de electroobtención", "A"),
            ("voltage", "Electrowinning cell voltage", "Voltaje de celda de electroobtención", "V"),
            ("flow", "Electrowinning electrolyte flow", "Caudal de electrolito de electroobtención", "m3/h")],
    "CAT": [("production", "Cathode production rate", "Tasa de producción de cátodos", "t/h")],
    "RAF": [("flow", "Raffinate return flow", "Caudal de retorno de refino", "m3/h"),
            ("copper", "Raffinate copper concentration", "Concentración de cobre en refino", "g/L")],
    "ACD": [("flow", "Acid dosing flow", "Caudal de dosificación de ácido", "m3/h")],
    "TSF": [("inflow", "Tailings facility inflow", "Entrada al depósito de relaves", "m3/h"),
            ("pond_level", "Tailings pond level", "Nivel de laguna de relaves", "m")],
    "MON": [("displacement", "Signed instrument displacement", "Desplazamiento firmado del instrumento", "mm")],
    "SUB": [("power", "Substation active power", "Potencia activa de subestación", "kW")],
    "MOT": [("power", "Motor active power", "Potencia activa del motor", "kW"),
            ("speed", "Motor speed", "Velocidad del motor", "rpm")],
}


def site_tag_catalog():
    """Return canonical engineering envelopes, not site calibration limits."""
    limits = {"%": (0, 100), "pH": (-2, 16), "degC": (-273.15, None)}
    tags = []
    for asset, rows in SITE_TAGS.items():
        for suffix, en, es, unit in rows:
            minimum, maximum = limits.get(unit, (0, None))
            if asset == "MON" and suffix == "displacement":
                minimum = -1_000_000
            tag = {"tag_id": f"{asset}.{suffix}", "asset_id": asset, "label": {"en": en, "es": es},
                   "unit": unit, "minimum": minimum}
            if maximum is not None:
                tag["maximum"] = maximum
            tags.append(tag)
    return tags
