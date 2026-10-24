export interface StateInfo {
  state: string
  type: 'state' | 'ut'
  cities: string[]
}

export const INDIA_STATES_AND_CITIES: StateInfo[] = [
  // ─── 28 STATES ─────────────────────────────────────────────────────────────
  {
    state: 'Andhra Pradesh',
    type: 'state',
    cities: [
      'Visakhapatnam', 'Vijayawada', 'Guntur', 'Nellore', 'Kurnool', 'Rajahmundry',
      'Tirupati', 'Kakinada', 'Kadapa', 'Anantapur', 'Vizianagaram', 'Eluru',
      'Ongole', 'Nandyal', 'Machilipatnam', 'Adoni', 'Tenali', 'Proddatur',
      'Chittoor', 'Hindupur', 'Bhimavaram', 'Madanapalle', 'Guntakal', 'Srikakulam',
      'Dharmavaram', 'Gudivada', 'Narasaraopet', 'Tadipatri', 'Mangalagiri', 'Amaravati'
    ],
  },
  {
    state: 'Arunachal Pradesh',
    type: 'state',
    cities: [
      'Itanagar', 'Naharlagun', 'Pasighat', 'Tawang', 'Ziro', 'Bomdila',
      'Along', 'Tezu', 'Roing', 'Namsai', 'Changlang', 'Khonsa', 'Bhalukpong'
    ],
  },
  {
    state: 'Assam',
    type: 'state',
    cities: [
      'Guwahati', 'Silchar', 'Dibrugarh', 'Jorhat', 'Nagaon', 'Tinsukia',
      'Tezpur', 'Bongaigaon', 'Dhubri', 'Diphu', 'North Lakhimpur', 'Karimganj',
      'Sivasagar', 'Goalpara', 'Barpeta', 'Haflong', 'Golaghat', 'Mangaldoi'
    ],
  },
  {
    state: 'Bihar',
    type: 'state',
    cities: [
      'Patna', 'Gaya', 'Bhagalpur', 'Muzaffarpur', 'Purnia', 'Darbhanga',
      'Bihar Sharif', 'Arrah', 'Begusarai', 'Katihar', 'Munger', 'Chhapra',
      'Danapur', 'Saharsa', 'Sasaram', 'Hajipur', 'Dehri', 'Siwan', 'Motihari',
      'Nawada', 'Bagaha', 'Buxar', 'Kishanganj', 'Sitamarhi', 'Jamalpur'
    ],
  },
  {
    state: 'Chhattisgarh',
    type: 'state',
    cities: [
      'Raipur', 'Bhilai', 'Bilaspur', 'Korba', 'Rajnandgaon', 'Raigarh',
      'Jagdalpur', 'Ambikapur', 'Dhamtari', 'Chirmiri', 'Mahasamund', 'Durg',
      'Kanker', 'Kawardha', 'Janjgir', 'Bhatapara'
    ],
  },
  {
    state: 'Goa',
    type: 'state',
    cities: [
      'Panaji', 'Margao', 'Vasco da Gama', 'Mapusa', 'Ponda', 'Bicholim',
      'Curchorem', 'Cuncolim', 'Canacona', 'Valpoi', 'Sanquelim', 'Pernem'
    ],
  },
  {
    state: 'Gujarat',
    type: 'state',
    cities: [
      'Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Bhavnagar', 'Jamnagar',
      'Junagadh', 'Gandhinagar', 'Anand', 'Navsari', 'Morbi', 'Nadiad',
      'Surendranagar', 'Bharuch', 'Mehsana', 'Bhuj', 'Porbandar', 'Palanpur',
      'Valsad', 'Vapi', 'Gondal', 'Veraval', 'Godhra', 'Patan', 'Dahod',
      'Botad', 'Amreli', 'Deesa', 'Jetpur', 'Ankleshwar'
    ],
  },
  {
    state: 'Haryana',
    type: 'state',
    cities: [
      'Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Yamunanagar', 'Rohtak',
      'Hisar', 'Karnal', 'Sonipat', 'Panchkula', 'Bhiwani', 'Sirsa',
      'Bahadurgarh', 'Jind', 'Thanesar', 'Kaithal', 'Rewari', 'Palwal', 'Hansi', 'Narnaul'
    ],
  },
  {
    state: 'Himachal Pradesh',
    type: 'state',
    cities: [
      'Shimla', 'Dharamshala', 'Solan', 'Mandi', 'Palampur', 'Baddi',
      'Nahan', 'Paonta Sahib', 'Sundarnagar', 'Chamba', 'Kullu', 'Manali',
      'Una', 'Hamirpur', 'Bilaspur', 'Kangra'
    ],
  },
  {
    state: 'Jharkhand',
    type: 'state',
    cities: [
      'Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro Steel City', 'Deoghar', 'Phusro',
      'Hazaribagh', 'Giridih', 'Ramgarh', 'Medininagar (Daltonganj)', 'Chirkunda',
      'Chaibasa', 'Jhumri Telaiya', 'Sahibganj', 'Dumka', 'Pakur'
    ],
  },
  {
    state: 'Karnataka',
    type: 'state',
    cities: [
      'Bengaluru', 'Mysuru', 'Hubballi-Dharwad', 'Mangaluru', 'Belagavi', 'Kalaburagi',
      'Davanagere', 'Ballari', 'Vijayapura', 'Shivamogga', 'Tumakuru', 'Raichur',
      'Bidar', 'Hosapete', 'Gadag-Betageri', 'Hassan', 'Udupi', 'Bhadravati',
      'Chitradurga', 'Kolar', 'Mandya', 'Chikkamagaluru', 'Gangavathi', 'Bagalkote', 'Ranebennuru'
    ],
  },
  {
    state: 'Kerala',
    type: 'state',
    cities: [
      'Thiruvananthapuram', 'Kochi', 'Kozhikode', 'Kollam', 'Thrissur', 'Kannur',
      'Alappuzha', 'Kottayam', 'Palakkad', 'Manjeri', 'Thalassery', 'Ponnani',
      'Vatakara', 'Kanhangad', 'Payyanur', 'Koyilandy', 'Neyyattinkara', 'Malappuram', 'Wayanad'
    ],
  },
  {
    state: 'Madhya Pradesh',
    type: 'state',
    cities: [
      'Indore', 'Bhopal', 'Jabalpur', 'Gwalior', 'Ujjain', 'Sagar',
      'Dewas', 'Satna', 'Ratlam', 'Rewa', 'Murwara (Katni)', 'Singrauli',
      'Burhanpur', 'Khandwa', 'Bhind', 'Chhindwara', 'Guna', 'Shivpuri',
      'Vidisha', 'Chhatarpur', 'Damoh', 'Mandsaur', 'Khargone', 'Neemuch', 'Pithampur'
    ],
  },
  {
    state: 'Maharashtra',
    type: 'state',
    cities: [
      'Mumbai', 'Pune', 'Nagpur', 'Thane', 'Nashik', 'Kalyan-Dombivli',
      'Vasai-Virar', 'Chhatrapati Sambhajinagar (Aurangabad)', 'Navi Mumbai', 'Solapur',
      'Mira-Bhayandar', 'Bhiwandi', 'Amravati', 'Nanded', 'Kolhapur', 'Ulhasnagar',
      'Sangli', 'Malegaon', 'Jalgaon', 'Akola', 'Latur', 'Dhule', 'Ahmednagar',
      'Chandrapur', 'Parbhani', 'Ichalkaranji', 'Jalna', 'Panvel', 'Satara', 'Ratnagiri'
    ],
  },
  {
    state: 'Manipur',
    type: 'state',
    cities: [
      'Imphal', 'Thoubal', 'Bishnupur', 'Churachandpur', 'Kakching', 'Ukhrul',
      'Senapati', 'Tamenglong', 'Jiribam', 'Moreh'
    ],
  },
  {
    state: 'Meghalaya',
    type: 'state',
    cities: [
      'Shillong', 'Tura', 'Nongstoin', 'Jowai', 'Baghmara', 'Williamnagar',
      'Resubelpara', 'Mairang', 'Cherrapunji (Sohra)', 'Dawki'
    ],
  },
  {
    state: 'Mizoram',
    type: 'state',
    cities: [
      'Aizawl', 'Lunglei', 'Saiha', 'Champhai', 'Kolasib', 'Serchhip',
      'Lawngtlai', 'Mamit', 'Hnahthial', 'Khawzawl'
    ],
  },
  {
    state: 'Nagaland',
    type: 'state',
    cities: [
      'Kohima', 'Dimapur', 'Mokokchung', 'Tuensang', 'Wokha', 'Zunheboto',
      'Mon', 'Phek', 'Kiphire', 'Longleng', 'Peren', 'Chumukedima'
    ],
  },
  {
    state: 'Odisha',
    type: 'state',
    cities: [
      'Bhubaneswar', 'Cuttack', 'Rourkela', 'Berhampur', 'Sambalpur', 'Puri',
      'Balasore', 'Bhadrak', 'Baripada', 'Jharsuguda', 'Jeypore', 'Bargarh',
      'Rayagada', 'Bolangir', 'Angul', 'Dhenkanal', 'Kendrapara', 'Paradip'
    ],
  },
  {
    state: 'Punjab',
    type: 'state',
    cities: [
      'Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala', 'Bathinda', 'Mohali (SAS Nagar)',
      'Hoshiarpur', 'Batala', 'Pathankot', 'Moga', 'Abohar', 'Malerkotla',
      'Khanna', 'Muktsar', 'Barnala', 'Firozpur', 'Kapurthala', 'Phagwara'
    ],
  },
  {
    state: 'Rajasthan',
    type: 'state',
    cities: [
      'Jaipur', 'Jodhpur', 'Kota', 'Bikaner', 'Ajmer', 'Udaipur',
      'Bhilwara', 'Alwar', 'Bharatpur', 'Sri Ganganagar', 'Sikar', 'Pali',
      'Chittorgarh', 'Tonk', 'Kishangarh', 'Beawar', 'Hanumangarh', 'Dholpur',
      'Sawai Madhopur', 'Churu', 'Barmer', 'Jaisalmer', 'Mount Abu', 'Bhiwadi'
    ],
  },
  {
    state: 'Sikkim',
    type: 'state',
    cities: [
      'Gangtok', 'Namchi', 'Geyzing', 'Mangan', 'Rangpo', 'Jorethang',
      'Singtam', 'Pelling', 'Ravangla'
    ],
  },
  {
    state: 'Tamil Nadu',
    type: 'state',
    cities: [
      'Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tirunelveli',
      'Tiruppur', 'Ranipet', 'Nagercoil', 'Thanjavur', 'Vellore', 'Kancheepuram',
      'Erode', 'Tiruvannamalai', 'Pollachi', 'Rajapalayam', 'Sivakasi', 'Pudukkottai',
      'Neyveli', 'Nagapattinam', 'Viluppuram', 'Dindigul', 'Thoothukudi', 'Hosur',
      'Ooty (Udhagamandalam)', 'Kodaikanal', 'Cuddalore', 'Kumbakonam'
    ],
  },
  {
    state: 'Telangana',
    type: 'state',
    cities: [
      'Hyderabad', 'Warangal', 'Nizamabad', 'Khammam', 'Karimnagar', 'Ramagundam',
      'Mahbubnagar', 'Nalgonda', 'Adilabad', 'Suryapet', 'Miryalaguda', 'Siddipet',
      'Jagtial', 'Mancherial', 'Kothagudem', 'Kamareddy', 'Secunderabad'
    ],
  },
  {
    state: 'Tripura',
    type: 'state',
    cities: [
      'Agartala', 'Dharmanagar', 'Udaipur', 'Kailashahar', 'Bishalgarh',
      'Teliamura', 'Khowai', 'Belonia', 'Melaghar', 'Ambassa', 'Sabroom'
    ],
  },
  {
    state: 'Uttar Pradesh',
    type: 'state',
    cities: [
      'Lucknow', 'Kanpur', 'Ghaziabad', 'Agra', 'Meerut', 'Varanasi',
      'Prayagraj (Allahabad)', 'Bareilly', 'Aligarh', 'Moradabad', 'Saharanpur',
      'Gorakhpur', 'Noida', 'Greater Noida', 'Firozabad', 'Jhansi', 'Muzaffarnagar',
      'Mathura', 'Budaun', 'Rampur', 'Shahjahanpur', 'Farrukhabad', 'Ayodhya',
      'Hapur', 'Etawah', 'Mirzapur', 'Bulandshahr', 'Sambhal', 'Amroha', 'Jaunpur'
    ],
  },
  {
    state: 'Uttarakhand',
    type: 'state',
    cities: [
      'Dehradun', 'Haridwar', 'Roorkee', 'Haldwani', 'Rudrapur', 'Kashipur',
      'Rishikesh', 'Kotdwar', 'Pithoragarh', 'Ramnagar', 'Mussoorie', 'Nainital',
      'Almora', 'Tehri', 'Ranikhet'
    ],
  },
  {
    state: 'West Bengal',
    type: 'state',
    cities: [
      'Kolkata', 'Howrah', 'Asansol', 'Siliguri', 'Durgapur', 'Bardhaman',
      'Malda', 'Baharampur', 'Habra', 'Kharagpur', 'Shantipur', 'Dankuni',
      'Dhulian', 'Ranaghat', 'Haldia', 'Raiganj', 'Krishnanagar', 'Nabadwip',
      'Medinipur', 'Jalpaiguri', 'Balurghat', 'Basirhat', 'Bankura', 'Darjeeling'
    ],
  },

  // ─── 8 UNION TERRITORIES ───────────────────────────────────────────────────
  {
    state: 'Andaman and Nicobar Islands',
    type: 'ut',
    cities: [
      'Port Blair', 'Diglipur', 'Mayabunder', 'Rangat', 'Garacharma', 'Bambooflat'
    ],
  },
  {
    state: 'Chandigarh',
    type: 'ut',
    cities: ['Chandigarh'],
  },
  {
    state: 'Dadra and Nagar Haveli and Daman and Diu',
    type: 'ut',
    cities: ['Silvassa', 'Daman', 'Diu', 'Amli', 'Dadra'],
  },
  {
    state: 'Delhi',
    type: 'ut',
    cities: [
      'New Delhi', 'Central Delhi', 'South Delhi', 'North Delhi', 'East Delhi',
      'West Delhi', 'Dwarka', 'Rohini', 'Connaught Place', 'Vasant Kunj',
      'Saket', 'Karol Bagh', 'Lajpat Nagar', 'Pitampura', 'Mayur Vihar'
    ],
  },
  {
    state: 'Jammu and Kashmir',
    type: 'ut',
    cities: [
      'Srinagar', 'Jammu', 'Anantnag', 'Baramulla', 'Kathua', 'Udhampur',
      'Sopore', 'Ganderbal', 'Pulwama', 'Kupwara', 'Rajouri', 'Poonch', 'Pahalgam', 'Gulmarg'
    ],
  },
  {
    state: 'Ladakh',
    type: 'ut',
    cities: ['Leh', 'Kargil', 'Diskit', 'Padum', 'Nubra'],
  },
  {
    state: 'Lakshadweep',
    type: 'ut',
    cities: ['Kavaratti', 'Agatti', 'Amini', 'Andrott', 'Minicoy'],
  },
  {
    state: 'Puducherry',
    type: 'ut',
    cities: ['Puducherry (Pondicherry)', 'Karaikal', 'Mahe', 'Yanam', 'Ozhukarai'],
  },
]

export const ALL_STATES: string[] = INDIA_STATES_AND_CITIES.map((s) => s.state)

export function getCitiesForState(stateName: string): string[] {
  const query = stateName.trim().toLowerCase()
  const match = INDIA_STATES_AND_CITIES.find(
    (s) => s.state.toLowerCase() === query || s.state.toLowerCase().includes(query)
  )
  return match ? match.cities : []
}

export function findStateForCity(cityName: string): string | undefined {
  const clean = cityName.trim().toLowerCase()
  const match = INDIA_STATES_AND_CITIES.find((s) =>
    s.cities.some((c) => c.toLowerCase() === clean)
  )
  return match?.state
}

export const getCitiesByStateName = getCitiesForState
