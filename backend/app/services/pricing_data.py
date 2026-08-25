"""
Real rate tables sourced from:
  - FedEx International Priority — Rate card June 16, 2026 (South WH)
  - DHL Express Worldwide       — ALL IN RATES 2026 (Effective Jan 1, 2026)
  - Atlantic Economy            — Gros Rate, effective July 15, 2026

Pricing rules:
  - DHL   : "ALL IN" rates already include fuel surcharge. Add 18% GST.
  - FedEx : Base rates (fuel surcharge per website ~26%). Add 18% GST on top of (base + fuel).
  - Atlantic : All-in per-kg rates. Add 18% GST.

Volumetric weight divisor : 5000 (standard air freight, L×W×H cm ÷ 5000)
"""

# ─────────────────────────────────────────────────────────────────────────────
# DHL Express Worldwide — Zone 1–14, 0.5–30 kg
# Non-document rates (documents up to 2 kg use lower doc rates)
# ALL IN (fuel included), before GST
# ─────────────────────────────────────────────────────────────────────────────

DHL_RATES = {
    #  weight : [z1, z2, z3, z4, z5, z6, z7, z8, z9, z10, z11, z12, z13, z14]
    0.5:  [2268, 2253, 2550, 2407, 3003, 3336, 2726, 6166, 2999, 4607, 6227, 2960, 5128, 3065],
    1.0:  [2739, 2701, 3103, 2703, 3709, 3986, 3153, 7870, 3410, 6000, 7190, 3329, 6375, 3170],
    1.5:  [3206, 3203, 3650, 2997, 4400, 4619, 3584, 9560, 3731, 6675, 8145, 3675, 7365, 3763],
    2.0:  [3674, 3691, 4196, 3286, 5087, 5256, 4013, 11251, 4182, 7353, 9094, 4014, 8359, 4330],
    2.5:  [4221, 4195, 4489, 3575, 5283, 5897, 4444, 12948, 4651, 8034, 10048, 4493, 9351, 4921],
    3.0:  [4587, 4592, 4992, 4038, 5733, 6410, 5021, 14721, 5144, 8735, 10457, 4962, 10271, 5386],
    3.5:  [4951, 4990, 5495, 4500, 6182, 6923, 5599, 16495, 5636, 9438, 10867, 5429, 11192, 5852],
    4.0:  [5315, 5386, 5998, 4962, 6632, 7436, 6175, 18268, 6129, 10139, 11278, 5897, 12113, 6318],
    4.5:  [5679, 5784, 6501, 5422, 7080, 7950, 6753, 20041, 6621, 10841, 11688, 6364, 13035, 6783],
    5.0:  [6043, 6182, 7003, 5884, 7529, 8462, 7331, 21817, 7113, 11542, 12097, 6832, 13956, 7249],
    5.5:  [6892, 7072, 7873, 6380, 8127, 8967, 7502, 23428, 7436, 15829, 15934, 7137, 14743, 7656],
    6.0:  [7738, 7943, 8741, 6865, 8721, 9485, 7750, 25042, 7740, 20100, 19777, 7420, 15531, 8059],
    6.5:  [8585, 8814, 9608, 7349, 9315, 10002, 7998, 26657, 8045, 24372, 23620, 7704, 16320, 8462],
    7.0:  [9431, 9686, 10475, 7834, 9909, 10519, 8248, 28272, 8348, 28643, 27464, 7986, 17108, 8865],
    7.5:  [10279, 10557, 11342, 8318, 10503, 11037, 8496, 29885, 8653, 32916, 31307, 8270, 17897, 9270],
    8.0:  [11124, 11429, 12209, 8801, 11097, 11554, 8744, 31499, 8956, 37187, 35150, 8553, 18684, 9674],
    8.5:  [11970, 12300, 13076, 9287, 11692, 12072, 8992, 33114, 9262, 41459, 38995, 8837, 19472, 10077],
    9.0:  [12817, 13171, 13943, 9770, 12286, 12589, 9240, 34729, 9567, 45730, 42838, 9121, 20261, 10480],
    9.5:  [13663, 14043, 14810, 10255, 12880, 13106, 9490, 36343, 9870, 50003, 46681, 9404, 21050, 10883],
    10.0: [14511, 14914, 15677, 10739, 13474, 13624, 9738, 37956, 10175, 54274, 50524, 9688, 21838, 11288],
    10.5: [15062, 15346, 15931, 11240, 13931, 14304, 10147, 38334, 10628, 54535, 50899, 10164, 22393, 11717],
    11.0: [15615, 15779, 16182, 11742, 14387, 14982, 10557, 38711, 11081, 54795, 51273, 10641, 22948, 12145],
    11.5: [16168, 16211, 16436, 12241, 14846, 15661, 10967, 39087, 11535, 55056, 51648, 11115, 23503, 12573],
    12.0: [16721, 16644, 16687, 12742, 15303, 16339, 11378, 39464, 11988, 55316, 52023, 11592, 24058, 13001],
    12.5: [17272, 17076, 16941, 13244, 15759, 17019, 11786, 39840, 12441, 55578, 52397, 12068, 24612, 13429],
    13.0: [17826, 17510, 17192, 13745, 16218, 17697, 12197, 40217, 12894, 55839, 52772, 12544, 25167, 13858],
    13.5: [18379, 17942, 17446, 14245, 16675, 18377, 12607, 40593, 13347, 56099, 53147, 13021, 25720, 14286],
    14.0: [18932, 18373, 17697, 14746, 17132, 19055, 13015, 40970, 13800, 56360, 53521, 13495, 26275, 14716],
    14.5: [19483, 18807, 17950, 15247, 17590, 19735, 13426, 41346, 14254, 56620, 53896, 13972, 26830, 16144],
    15.0: [20036, 19239, 18202, 15747, 18047, 20413, 13836, 41724, 14707, 56881, 54271, 14448, 27385, 15572],
    15.5: [20589, 19672, 18455, 16248, 18505, 21092, 14245, 42101, 15160, 57143, 54643, 14924, 27940, 16000],
    16.0: [21141, 20104, 18707, 16750, 18962, 21770, 14655, 42477, 15613, 57404, 55018, 15401, 28495, 16429],
    16.5: [21694, 20537, 18960, 17251, 19419, 22450, 15065, 42854, 16066, 57664, 55393, 15875, 29050, 16857],
    17.0: [22247, 20969, 19212, 17751, 19877, 23128, 15474, 43230, 16520, 57925, 55767, 16352, 29605, 17285],
    17.5: [22800, 21403, 19465, 18252, 20334, 23806, 15884, 43607, 16973, 58185, 56142, 16828, 30159, 17713],
    18.0: [23351, 21835, 19717, 18753, 20791, 24486, 16295, 43983, 17426, 58446, 56517, 17305, 30713, 18143],
    18.5: [23904, 22266, 19970, 19253, 21249, 25164, 16703, 44360, 17879, 58708, 56892, 17781, 31267, 18571],
    19.0: [24457, 22700, 20222, 19754, 21706, 25844, 17114, 44738, 18332, 58968, 57266, 18256, 31822, 18999],
    19.5: [25009, 23132, 20475, 20256, 22163, 26522, 17524, 45114, 18785, 59229, 57641, 18732, 32377, 19428],
    20.0: [25562, 23565, 20727, 20757, 22621, 27201, 17933, 45491, 19239, 59489, 58016, 19208, 32932, 19856],
    21.0: [26102, 24398, 21770, 21226, 23362, 27737, 18529, 50010, 20213, 64064, 62719, 20166, 34843, 20784],
    22.0: [26643, 25233, 22814, 21695, 24102, 28274, 19126, 54531, 21185, 68637, 67420, 21124, 36752, 21710],
    23.0: [27182, 26067, 23856, 22166, 24844, 28809, 19722, 59050, 22157, 73211, 72123, 22083, 38663, 22637],
    24.0: [27722, 26902, 24900, 22636, 25585, 29346, 20318, 63571, 23130, 77784, 76824, 23041, 40574, 23565],
    25.0: [28263, 27735, 25943, 23105, 26325, 29881, 20914, 68091, 24102, 82359, 81527, 23999, 42483, 24491],
    26.0: [28803, 28570, 26985, 23576, 27066, 30418, 21510, 72610, 25076, 86933, 86228, 24957, 44393, 25419],
    27.0: [29342, 29403, 28029, 24045, 27808, 30953, 22106, 77131, 26049, 91506, 90931, 25917, 46304, 26347],
    28.0: [29883, 30238, 29073, 24514, 28548, 31489, 22702, 81650, 27021, 96081, 95633, 26875, 48213, 27273],
    29.0: [30423, 31071, 30115, 24985, 29289, 32026, 23298, 86171, 27993, 100653, 100336, 27833, 50124, 28200],
    30.0: [30964, 31906, 31159, 25455, 30031, 32561, 23893, 90691, 28966, 105228, 105037, 28791, 52035, 29128],
}

# Per-kg extrapolation above 30kg (use zone-specific ~per-kg from last bracket)
DHL_PER_KG_ABOVE_30 = [1054, 1063, 1038, 849, 1001, 1085, 797, 4520, 966, 5257, 5240, 960, 1931, 993]

DHL_ZONE_MAP = {
    # Zone 1
    'uae': 1, 'united arab emirates': 1, 'bangladesh': 1, 'bhutan': 1,
    'maldives': 1, 'nepal': 1, 'sri lanka': 1,
    # Zone 2
    'hong kong': 2, 'hong kong sar': 2, 'hong kong sar china': 2,
    'malaysia': 2, 'singapore': 2, 'thailand': 2,
    # Zone 3
    'china': 3,
    # Zone 4
    'bahrain': 4, 'jordan': 4, 'kuwait': 4, 'oman': 4, 'pakistan': 4, 'qatar': 4,
    'saudi arabia': 4,
    # Zone 5
    'brunei': 5, 'cambodia': 5, 'japan': 5, 'laos': 5, 'macau': 5,
    'macau sar china': 5, 'myanmar': 5, 'philippines': 5, 'south korea': 5,
    'korea': 5, 'taiwan': 5, 'timor-leste': 5, 'east timor': 5, 'vietnam': 5,
    'indonesia': 5,
    # Zone 6
    'new zealand': 6, 'papua new guinea': 6,
    # Zone 7
    'austria': 7, 'belgium': 7, 'czech republic': 7, 'denmark': 7, 'france': 7,
    'germany': 7, 'hungary': 7, 'ireland': 7, 'italy': 7, 'luxembourg': 7,
    'monaco': 7, 'netherlands': 7, 'poland': 7, 'portugal': 7, 'romania': 7,
    'slovakia': 7, 'spain': 7, 'sweden': 7, 'switzerland': 7,
    'united kingdom': 7, 'uk': 7, 'great britain': 7, 'england': 7,
    'vatican city': 7,
    # Zone 8
    'andorra': 8, 'belarus': 8, 'bulgaria': 8, 'cyprus': 8, 'estonia': 8,
    'falkland islands': 8, 'faroe islands': 8, 'finland': 8, 'gibraltar': 8,
    'greece': 8, 'greenland': 8, 'guernsey': 8, 'iceland': 8, 'israel': 8,
    'jersey': 8, 'latvia': 8, 'lithuania': 8, 'malta': 8, 'norway': 8,
    'slovenia': 8, 'turkey': 8,
    # Zone 9
    'american samoa': 9, 'guam': 9, 'marshall islands': 9, 'mexico': 9,
    'northern mariana islands': 9, 'puerto rico': 9, 'us virgin islands': 9,
    'virgin islands': 9,
    # Zone 10
    'argentina': 10, 'aruba': 10, 'bahamas': 10, 'barbados': 10, 'belize': 10,
    'bermuda': 10, 'bolivia': 10, 'bonaire': 10, 'brazil': 10,
    'cayman islands': 10, 'chile': 10, 'colombia': 10, 'costa rica': 10,
    'cuba': 10, 'curacao': 10, 'dominica': 10, 'dominican republic': 10,
    'ecuador': 10, 'el salvador': 10, 'french guyana': 10, 'french guiana': 10,
    'grenada': 10, 'guadeloupe': 10, 'guatemala': 10, 'guyana': 10,
    'haiti': 10, 'honduras': 10, 'jamaica': 10, 'martinique': 10,
    'montserrat': 10, 'nicaragua': 10, 'panama': 10, 'paraguay': 10,
    'peru': 10, 'st. kitts': 10, 'saint kitts': 10, 'st. lucia': 10,
    'saint lucia': 10, 'st. maarten': 10, 'st. vincent': 10,
    'saint vincent': 10, 'suriname': 10, 'trinidad': 10,
    'trinidad and tobago': 10, 'trinidad & tobago': 10,
    'turks and caicos': 10, 'turks & caicos': 10, 'uruguay': 10,
    'venezuela': 10, 'british virgin islands': 10, 'virgin islands-british': 10,
    # Zone 11 (difficult / remote destinations)
    'afghanistan': 11, 'albania': 11, 'algeria': 11, 'angola': 11,
    'armenia': 11, 'azerbaijan': 11, 'bosnia': 11, 'bosnia and herzegovina': 11,
    'botswana': 11, 'burkina faso': 11, 'burundi': 11, 'cameroon': 11,
    'cape verde': 11, 'central african republic': 11, 'chad': 11,
    'comoros': 11, 'congo': 11, 'cook islands': 11, 'croatia': 11,
    'djibouti': 11, 'eritrea': 11, 'ethiopia': 11, 'fiji': 11, 'gabon': 11,
    'gambia': 11, 'georgia': 11, 'guinea': 11, 'guinea-bissau': 11,
    'equatorial guinea': 11, 'kazakhstan': 11, 'kiribati': 11, 'kosovo': 11,
    'kyrgyzstan': 11, 'laos': 11, 'lebanon': 11, 'lesotho': 11,
    'liberia': 11, 'libya': 11, 'malawi': 11, 'mali': 11, 'mauritania': 11,
    'moldova': 11, 'mongolia': 11, 'montenegro': 11, 'morocco': 11,
    'namibia': 11, 'nauru': 11, 'niger': 11, 'north macedonia': 11,
    'macedonia': 11, 'palau': 11, 'rwanda': 11, 'samoa': 11,
    'san marino': 11, 'senegal': 11, 'serbia': 11, 'seychelles': 11,
    'sierra leone': 11, 'solomon islands': 11, 'somalia': 11,
    'south sudan': 11, 'syria': 11, 'tahiti': 11, 'french polynesia': 11,
    'tajikistan': 11, 'togo': 11, 'tuvalu': 11, 'ukraine': 11,
    'uzbekistan': 11, 'vanuatu': 11, 'western sahara': 11, 'yemen': 11,
    'zambia': 11, 'new caledonia': 11,
    # Zone 12
    'usa': 12, 'united states': 12, 'united states of america': 12, 'america': 12,
    # Zone 13
    'egypt': 13, 'ghana': 13, 'kenya': 13, 'mauritius': 13, 'mozambique': 13,
    'south africa': 13, 'sudan': 13, 'tanzania': 13, 'uganda': 13,
    'zimbabwe': 13,
    # Zone 14
    'australia': 14,
}


# ─────────────────────────────────────────────────────────────────────────────
# FedEx International Priority — Package rates
# Zones A–N (index 0–13), weights 0.5–20 kg in 0.5 kg steps
# Base freight ONLY — fuel surcharge ~26% applied separately, then +18% GST
# ─────────────────────────────────────────────────────────────────────────────

FEDEX_ZONES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N']

FEDEX_PACKAGE_RATES = {
    #  wt  : [A,    B,    C,    D,    E,    F,    G,    H,    I,    J,    K,     L,    M,    N   ]
    0.5:  [1022, 1080,  830, 1403, 1387, 1064,  939, 1433, 1437, 1497, 1472, 1127, 1092, 1635],
    1.0:  [1170, 1153,  875, 1478, 1527, 1101, 1187, 1642, 1505, 1627, 1652, 1265, 1231, 1755],
    1.5:  [1359, 1410, 1030, 1758, 1820, 1275, 1345, 1949, 1777, 1831, 1859, 1444, 1429, 1975],
    2.0:  [1548, 1666, 1185, 2039, 2113, 1449, 1509, 2257, 2048, 2036, 2067, 1626, 1627, 2195],
    2.5:  [1737, 1922, 1340, 2319, 2427, 1610, 1672, 2565, 2319, 2240, 2275, 1808, 1825, 2414],
    3.0:  [2317, 2376, 2012, 2549, 2597, 1870, 2089, 2709, 2669, 2718, 2860, 2232, 2318, 2821],
    3.5:  [2479, 2499, 2083, 2650, 2789, 2020, 2247, 2964, 2890, 2922, 3137, 2412, 2480, 3095],
    4.0:  [2641, 2621, 2153, 2822, 2932, 2183, 2405, 3220, 3110, 3126, 3415, 2607, 2642, 3369],
    4.5:  [2804, 2743, 2224, 2994, 3127, 2334, 2564, 3445, 3331, 3330, 3692, 2779, 2805, 3643],
    5.0:  [2966, 2866, 2294, 3165, 3268, 2486, 2798, 3730, 3552, 3534, 3969, 2983, 2967, 3917],
    5.5:  [3406, 4676, 3059, 4674, 3596, 2736, 3060, 4716, 4400, 4802, 6532, 3296, 3567, 6532],
    6.0:  [3570, 4907, 3202, 4881, 3797, 2879, 3186, 4871, 4660, 5074, 6859, 3459, 3738, 6859],
    6.5:  [3734, 5138, 3346, 5087, 3934, 3035, 3350, 5025, 4920, 5347, 7186, 3610, 3910, 7186],
    7.0:  [3898, 5370, 3489, 5293, 4138, 3171, 3460, 5180, 5179, 5619, 7513, 3795, 4081, 7513],
    7.5:  [4063, 5601, 3633, 5500, 4272, 3308, 3608, 5334, 5439, 5892, 7840, 3955, 4252, 7840],
    8.0:  [4227, 5832, 4017, 5706, 4724, 3375, 3787, 5488, 5698, 6396, 8167, 4103, 4424, 8167],
    8.5:  [4391, 6063, 4170, 5913, 4862, 3441, 3914, 5643, 5958, 6678, 8494, 4264, 4595, 8494],
    9.0:  [4555, 6294, 4323, 6119, 5040, 3588, 4062, 5797, 6218, 6961, 8821, 4432, 4767, 8821],
    9.5:  [4720, 6525, 4475, 6325, 5262, 3712, 4220, 5952, 6477, 7243, 9147, 4575, 4938, 9147],
    10.0: [4884, 6756, 4628, 6532, 5434, 3866, 4357, 6106, 6737, 7526, 9474, 4830, 5110, 9474],
    10.5: [5033, 6977, 4733, 6708, 5578, 4011, 4515, 6750, 6986, 7865, 9789, 5065, 5265, 9789],
    11.0: [5184, 7197, 4837, 6885, 5810, 4164, 4689, 6985, 7236, 8180, 10103, 5299, 5423, 10103],
    11.5: [5336, 7417, 4941, 7061, 5961, 4319, 4900, 7219, 7485, 8495, 10418, 5532, 5581, 10418],
    12.0: [5487, 7638, 5045, 7238, 6127, 4508, 5117, 7454, 7735, 8810, 10732, 5765, 5739, 10732],
    12.5: [5639, 7858, 5149, 7415, 6310, 4663, 5333, 7689, 7984, 9125, 11046, 5999, 5897, 11046],
    13.0: [5791, 8078, 5253, 7591, 6548, 4811, 5539, 7924, 8233, 9440, 11361, 6232, 6055, 11361],
    13.5: [5942, 8299, 5357, 7768, 6783, 4983, 5755, 8159, 8483, 9755, 11675, 6336, 6213, 11675],
    14.0: [6094, 8519, 5461, 7944, 6917, 5119, 5971, 8394, 8732, 10071, 11989, 6532, 6371, 11989],
    14.5: [6245, 8739, 5565, 8121, 7042, 5260, 6182, 8628, 8982, 10386, 12304, 6730, 6530, 12304],
    15.0: [6397, 8960, 5669, 8297, 7231, 5434, 6393, 8863, 9231, 10701, 12618, 6926, 6688, 12618],
    15.5: [6549, 9180, 5799, 8474, 8000, 5359, 6699, 9098, 9480, 11016, 12932, 7313, 6906, 12932],
    16.0: [6700, 9400, 6928, 8650, 8129, 5514, 6847, 9333, 9730, 11331, 13247, 7513, 7066, 13247],
    16.5: [6852, 9621, 7051, 8827, 8394, 5652, 7032, 9568, 9979, 11646, 13561, 7715, 7225, 13561],
    17.0: [7004, 9841, 7174, 9003, 8520, 5800, 7248, 9802, 10229, 11961, 13876, 7917, 7385, 13876],
    17.5: [7155, 10062, 7296, 9180, 8715, 5944, 7459, 10037, 10478, 12276, 14190, 8119, 7544, 14190],
    18.0: [7307, 10282, 7419, 9356, 8911, 6093, 7675, 10272, 10727, 12591, 14504, 8321, 7703, 14504],
    18.5: [7458, 10502, 7542, 9533, 9107, 6302, 7886, 10507, 10977, 12907, 14819, 8522, 7863, 14819],
    19.0: [7610, 10723, 7664, 9709, 9380, 6392, 8092, 10742, 11226, 13222, 15133, 8723, 8022, 15133],
    19.5: [7762, 10943, 7787, 9886, 9577, 6558, 8308, 10976, 11476, 13537, 15447, 8924, 8182, 15447],
    20.0: [7913, 11163, 7910, 10062, 9693, 6693, 8530, 11211, 11725, 13852, 15762, 9126, 8341, 15762],
}

# Per-kg rate (applied to FULL chargeable weight) for heavier weights
FEDEX_PER_KG = {
    (20, 44):  [422, 552, 392, 498, 487, 337, 415, 597, 585, 692, 785, 456, 440, 785],
    (45, 70):  [347, 534, 352, 502, 468, 339, 413, 594, 539, 641, 835, 455, 362, 835],
    (71, 99):  [326, 453, 288, 453, 474, 700, 700, 574, 700, 600, 757, 700, 373, 834],
}

FEDEX_FUEL_SURCHARGE_RATE = 0.26   # 26% — verify at fedex.com/in for current rate

FEDEX_ZONE_MAP = {
    # Zone A
    'uae': 'A', 'united arab emirates': 'A',
    # Zone B
    'bangladesh': 'B', 'bhutan': 'B', 'maldives': 'B', 'nepal': 'B',
    'pakistan': 'B', 'singapore': 'B', 'sri lanka': 'B',
    # Zone C
    'afghanistan': 'C', 'egypt': 'C', 'iraq': 'C', 'lebanon': 'C',
    'myanmar': 'C', 'palestinian territory': 'C', 'saudi arabia': 'C',
    'syria': 'C', 'syrian arab republic': 'C', 'turkmenistan': 'C', 'yemen': 'C',
    # Zone D
    'china': 'D', 'hong kong': 'D', 'hong kong sar': 'D',
    'hong kong sar china': 'D', 'thailand': 'D',
    # Zone E
    'american samoa': 'E', 'australia': 'E', 'cambodia': 'E',
    'cook islands': 'E', 'east timor': 'E', 'timor-leste': 'E', 'guam': 'E',
    'indonesia': 'E', 'kiribati': 'E', 'laos': 'E', 'macau': 'E',
    'macau sar china': 'E', 'malaysia': 'E', 'marshall islands': 'E',
    'micronesia': 'E', 'new caledonia': 'E', 'new zealand': 'E',
    'northern mariana islands': 'E', 'palau': 'E', 'papua new guinea': 'E',
    'philippines': 'E', 'solomon islands': 'E', 'south korea': 'E',
    'korea': 'E', 'taiwan': 'E', 'tonga': 'E', 'tuvalu': 'E', 'vietnam': 'E',
    # Zone F
    'austria': 'F', 'belgium': 'F', 'denmark': 'F', 'faroe islands': 'F',
    'finland': 'F', 'france': 'F', 'germany': 'F', 'greenland': 'F',
    'guadeloupe': 'F', 'luxembourg': 'F', 'monaco': 'F', 'netherlands': 'F',
    'portugal': 'F', 'spain': 'F', 'switzerland': 'F',
    'united kingdom': 'F', 'uk': 'F', 'great britain': 'F', 'england': 'F',
    # Zone G
    'mexico': 'G', 'usa': 'G', 'united states': 'G',
    'united states of america': 'G', 'america': 'G',
    # Zone H
    'japan': 'H',
    # Zone I
    'albania': 'I', 'armenia': 'I', 'azerbaijan': 'I', 'bosnia': 'I',
    'bosnia and herzegovina': 'I', 'bulgaria': 'I', 'croatia': 'I',
    'cyprus': 'I', 'czech republic': 'I', 'estonia': 'I', 'georgia': 'I',
    'greece': 'I', 'hungary': 'I', 'iceland': 'I', 'ireland': 'I',
    'italy': 'I', 'kazakhstan': 'I', 'kyrgyzstan': 'I', 'latvia': 'I',
    'liechtenstein': 'I', 'lithuania': 'I', 'north macedonia': 'I',
    'macedonia': 'I', 'malta': 'I', 'montenegro': 'I', 'norway': 'I',
    'poland': 'I', 'moldova': 'I', 'republic of moldova': 'I',
    'romania': 'I', 'russia': 'I', 'russian federation': 'I',
    'serbia': 'I', 'slovakia': 'I', 'slovenia': 'I', 'sweden': 'I',
    'turkey': 'I', 'ukraine': 'I', 'uzbekistan': 'I',
    # Zone J (Latin America & Caribbean)
    'antigua': 'J', 'antigua and barbuda': 'J', 'argentina': 'J', 'aruba': 'J',
    'bahamas': 'J', 'barbados': 'J', 'belize': 'J', 'bermuda': 'J',
    'bolivia': 'J', 'bonaire': 'J', 'brazil': 'J', 'british virgin islands': 'J',
    'cayman islands': 'J', 'chile': 'J', 'colombia': 'J', 'costa rica': 'J',
    'curacao': 'J', 'dominica': 'J', 'dominican republic': 'J',
    'ecuador': 'J', 'el salvador': 'J', 'grenada': 'J', 'guatemala': 'J',
    'guyana': 'J', 'haiti': 'J', 'honduras': 'J', 'jamaica': 'J',
    'martinique': 'J', 'nicaragua': 'J', 'panama': 'J', 'paraguay': 'J',
    'peru': 'J', 'puerto rico': 'J', 'st. kitts': 'J', 'saint kitts': 'J',
    'st. maarten': 'J', 'st. martin': 'J', 'st. vincent': 'J',
    'suriname': 'J', 'trinidad': 'J', 'trinidad and tobago': 'J',
    'trinidad & tobago': 'J', 'turks and caicos': 'J', 'turks & caicos': 'J',
    'uruguay': 'J', 'us virgin islands': 'J', 'venezuela': 'J',
    # Zone K
    'south africa': 'K',
    # Zone L
    'canada': 'L',
    # Zone M
    'bahrain': 'M', 'kuwait': 'M', 'oman': 'M', 'qatar': 'M',
    # Zone N (Africa, excluding South Africa, Egypt)
    'algeria': 'N', 'angola': 'N', 'benin': 'N', 'burkina faso': 'N',
    'burundi': 'N', 'cameroon': 'N', 'cape verde': 'N',
    'central african republic': 'N', 'chad': 'N', 'comoros': 'N',
    'congo': 'N', 'democratic republic of the congo': 'N', 'djibouti': 'N',
    'equatorial guinea': 'N', 'eritrea': 'N', 'ethiopia': 'N', 'gabon': 'N',
    'gambia': 'N', 'ghana': 'N', 'guinea': 'N', 'guinea-bissau': 'N',
    'kenya': 'N', 'lesotho': 'N', 'liberia': 'N', 'libya': 'N',
    'madagascar': 'N', 'malawi': 'N', 'mali': 'N', 'mauritania': 'N',
    'mauritius': 'N', 'morocco': 'N', 'mozambique': 'N', 'namibia': 'N',
    'niger': 'N', 'nigeria': 'N', 'rwanda': 'N', 'senegal': 'N',
    'seychelles': 'N', 'sierra leone': 'N', 'somalia': 'N',
    'south sudan': 'N', 'sudan': 'N', 'swaziland': 'N', 'eswatini': 'N',
    'tanzania': 'N', 'togo': 'N', 'tunisia': 'N', 'uganda': 'N',
    'united republic of tanzania': 'N', 'western sahara': 'N',
    'zambia': 'N', 'zimbabwe': 'N',
}


# ─────────────────────────────────────────────────────────────────────────────
# Atlantic Economy — Per-kg all-in rates (excluding GST)
# Weight brackets: <6 | 6+ | 8+ | 11+ | 16+ | 21+ | 26+  (kg)
# Only services where weight >= 6 kg (below that, DHL/FedEx only)
# rates = {country_key: [rate_6plus, rate_8plus, rate_11plus, rate_16plus, rate_21plus, rate_26plus]}
# ─────────────────────────────────────────────────────────────────────────────

ATLANTIC_RATES = {
    # per-kg rate × weight = freight, then +18% GST
    # [6+, 8+, 11+, 16+, 21+, 26+]
    'uae':                       (285, 285, 285, 285, 285, 285),
    'united arab emirates':      (285, 285, 285, 285, 285, 285),
    'singapore':                 (260, 250, 250, 245, 240, 240),
    'malaysia':                  (200, 200, 200, 200, 200, 200),
    'hong kong':                 (300, 300, 300, 300, 300, 300),
    'hong kong sar':             (300, 300, 300, 300, 300, 300),
    'hong kong sar china':       (300, 300, 300, 300, 300, 300),
    'thailand':                  (595, 585, 585, 585, 585, 585),
    'nepal':                     (235, 235, 235, 235, 235, 235),
    'sri lanka':                 (180, 180, 150, 150, 150, 150),
    'bhutan':                    (435, 435, 435, 435, 435, 435),
    'maldives':                  (470, 470, 470, 470, 470, 470),
    'oman':                      (290, 290, 290, 290, 290, 290),
    'bahrain':                   (570, 560, 545, 535, 530, 530),
    'kuwait':                    (425, 425, 410, 410, 410, 410),
    'qatar':                     (620, 595, 570, 555, 545, 540),
    'saudi arabia':              (620, 585, 560, 535, 525, 510),
    'ghana':                     (500, 500, 500, 480, 480, 480),
    'kenya':                     (325, 325, 325, 325, 325, 325),
    'zambia':                    (400, 400, 400, 400, 400, 400),
    'mauritius':                 (355, 355, 355, 355, 355, 355),
    'tanzania':                  (340, 340, 340, 340, 340, 340),
    'uganda':                    (400, 400, 400, 400, 400, 400),
    'zimbabwe':                  (440, 440, 440, 430, 430, 430),
    'nigeria':                   (390, 390, 390, 390, 390, 390),
    'madagascar':                (765, 680, 625, 625, 625, 625),
    'malawi':                    (625, 575, 560, 560, 560, 560),
    'mozambique':                (570, 570, 570, 535, 535, 535),
    'seychelles':                (725, 725, 725, 725, 725, 725),
    # United Kingdom
    'united kingdom':            (500, 470, 450, 425, 415, 410),
    'uk':                        (500, 470, 450, 425, 415, 410),
    'great britain':             (500, 470, 450, 425, 415, 410),
    'england':                   (500, 470, 450, 425, 415, 410),
    # European countries (DPD economy service)
    'austria':                   (650, 610, 580, 545, 530, 520),
    'belgium':                   (650, 610, 580, 545, 530, 520),
    'bulgaria':                  (815, 730, 700, 630, 595, 570),
    'croatia':                   (710, 650, 625, 580, 555, 540),
    'czech republic':            (695, 640, 610, 570, 550, 535),
    'denmark':                   (665, 620, 590, 555, 540, 525),
    'estonia':                   (710, 650, 625, 580, 555, 540),
    'finland':                   (710, 650, 625, 580, 555, 540),
    'france':                    (665, 620, 590, 555, 540, 525),
    'germany':                   (565, 545, 530, 510, 505, 500),
    'hungary':                   (735, 670, 645, 590, 565, 550),
    'ireland':                   (740, 675, 630, 580, 555, 540),
    'italy':                     (715, 655, 620, 575, 555, 540),
    'latvia':                    (710, 650, 625, 580, 555, 540),
    'lithuania':                 (710, 650, 625, 580, 555, 540),
    'luxembourg':                (680, 630, 595, 560, 540, 525),
    'netherlands':               (650, 610, 575, 545, 525, 520),
    'poland':                    (690, 640, 605, 565, 545, 530),
    'portugal':                  (780, 705, 665, 605, 575, 555),
    'romania':                   (825, 735, 700, 630, 595, 570),
    'slovakia':                  (710, 650, 630, 580, 555, 540),
    'slovenia':                  (710, 650, 630, 580, 555, 540),
    'spain':                     (750, 685, 640, 590, 565, 545),
    'sweden':                    (750, 685, 640, 590, 565, 545),
    'switzerland':               (1210, 1030, 885, 760, 695, 695),
    'norway':                    (1210, 1030, 885, 760, 695, 695),
    # Australia zones — use zone 1 (major cities) as default for now
    'australia':                 (560, 540, 515, 505, 475, 475),
    # New Zealand
    'new zealand':               (595, 570, 550, 540, 530, 530),
    # Canada zones (use zone 1 rate as default)
    'canada':                    (650, 620, 595, 595, 595, 590),
    # USA Premium Ground (zone 2 as default)
    'usa':                       (875, 875, 760, 715, 700, 700),
    'united states':             (875, 875, 760, 715, 700, 700),
    'united states of america':  (875, 875, 760, 715, 700, 700),
    'america':                   (875, 875, 760, 715, 700, 700),
    # South/Southeast Asia
    'bangladesh':                (665, 640, 610, 585, 585, 585),
    'china':                     (940, 930, 905, 885, 885, 885),
    'japan':                     (835, 805, 770, 740, 740, 740),
    'south korea':               (925, 870, 805, 750, 750, 750),
    'korea':                     (925, 870, 805, 750, 750, 750),
    'taiwan':                    (810, 785, 760, 735, 735, 735),
    'vietnam':                   (750, 925, 895, 870, 870, 870),
    'philippines':               (825, 795, 750, 710, 710, 710),
    'indonesia':                 (925, 885, 845, 805, 805, 805),
    'cambodia':                  (720, 705, 680, 655, 655, 655),
    'macau':                     (970, 925, 870, 825, 825, 825),
    'brunei':                    (970, 960, 935, 910, 910, 910),
    # Middle East / Others
    'jordan':                    (875, 835, 775, 735, 735, 735),
    'egypt':                     (865, 815, 775, 735, 735, 735),
    'mexico':                    (1655, 1615, 1555, 1515, 1515, 1515),
}

ATLANTIC_SERVICE_NAME = "Atlantic Economy"
ATLANTIC_ESTIMATED_DAYS = "5–10 working days"
ATLANTIC_MIN_WEIGHT_KG = 6.0

# ─────────────────────────────────────────────────────────────────────────────
# UPS Express Saver — Base Rates & Zone Maps
# ─────────────────────────────────────────────────────────────────────────────

UPS_SERVICE_NAME = "UPS Express Saver"
UPS_ESTIMATED_DAYS = "3–5 working days"
UPS_FUEL_SURCHARGE_RATE = 0.22  # 22% fuel surcharge

UPS_ZONE_MAP = {
    'united states': 1, 'usa': 1, 'canada': 1,
    'united kingdom': 2, 'uk': 2, 'germany': 2, 'france': 2, 'italy': 2, 'netherlands': 2,
    'uae': 3, 'united arab emirates': 3, 'saudi arabia': 3, 'qatar': 3, 'kuwait': 3, 'oman': 3, 'bahrain': 3,
    'singapore': 4, 'malaysia': 4, 'thailand': 4, 'australia': 4, 'japan': 4,
}

UPS_PACKAGE_RATES = {
    # weight : [Zone 1 (US/CA), Zone 2 (EU), Zone 3 (ME), Zone 4 (APAC)]
    0.5:  [1850, 1950, 1650, 1750],
    1.0:  [2200, 2350, 1950, 2100],
    1.5:  [2550, 2750, 2250, 2450],
    2.0:  [2900, 3150, 2550, 2800],
    2.5:  [3300, 3550, 2850, 3150],
    3.0:  [3650, 3950, 3150, 3500],
    4.0:  [4350, 4750, 3750, 4200],
    5.0:  [5050, 5550, 4350, 4900],
    10.0: [8500, 9500, 7200, 8300],
    15.0: [11800, 13200, 9800, 11500],
    20.0: [15000, 16800, 12400, 14700],
}
UPS_PER_KG_ABOVE_20 = [650, 720, 520, 620]

# ─────────────────────────────────────────────────────────────────────────────
# Aramex Express — Base Rates & Zone Maps
# ─────────────────────────────────────────────────────────────────────────────

ARAMEX_SERVICE_NAME = "Aramex Parcel Express"
ARAMEX_ESTIMATED_DAYS = "4–7 working days"
ARAMEX_FUEL_SURCHARGE_RATE = 0.18  # 18% fuel surcharge

ARAMEX_ZONE_MAP = {
    'uae': 1, 'united arab emirates': 1, 'saudi arabia': 1, 'qatar': 1, 'kuwait': 1, 'oman': 1, 'bahrain': 1,
    'united kingdom': 2, 'uk': 2, 'germany': 2, 'france': 2, 'netherlands': 2,
    'united states': 3, 'usa': 3, 'canada': 3,
    'singapore': 4, 'malaysia': 4, 'australia': 4, 'sri lanka': 4, 'bangladesh': 4,
}

ARAMEX_PACKAGE_RATES = {
    # weight : [Zone 1 (ME), Zone 2 (EU), Zone 3 (US/CA), Zone 4 (APAC)]
    0.5:  [1450, 1850, 1900, 1600],
    1.0:  [1750, 2200, 2300, 1900],
    1.5:  [2050, 2550, 2700, 2200],
    2.0:  [2350, 2900, 3100, 2500],
    2.5:  [2650, 3250, 3500, 2800],
    3.0:  [2950, 3600, 3900, 3100],
    4.0:  [3500, 4300, 4700, 3700],
    5.0:  [4050, 5000, 5500, 4300],
    10.0: [6800, 8500, 9200, 7200],
    15.0: [9500, 11800, 12800, 10100],
    20.0: [12000, 15000, 16200, 12800],
}
ARAMEX_PER_KG_ABOVE_20 = [480, 620, 680, 530]

