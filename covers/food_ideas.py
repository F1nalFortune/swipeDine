"""Picture ideas for restaurants we haven't researched yet.

Each one shows a dish that's typical for that kind of food, or that the restaurant's own name mentions. It never claims
to be their signature dish. Once you write a real reason in data/why_people_go.csv, write a picture to match it.
"""
import hashlib, re

# Type of food -> (picture, colors). Add your own anywhere.
FOOD = {
"Pizza": [
 ("A bubbling Margherita pizza with charred edges, torn basil and pools of melted mozzarella", "tomato red, basil green, cream"),
 ("A hand lifts a slice of pepperoni pizza, long strings of cheese stretching back to the round pizza", "pepperoni red, gold, dark olive"),
 ("A white pizza with ricotta, garlic and wilted spinach on a crisp golden crust", "warm white, spinach green, toasted gold"),
 ("A thick square slice of Sicilian pizza with a crunchy golden base and chunky tomato sauce", "brick red, gold, teal"),
 ("A sausage and roasted pepper pizza, glistening and sliced, one piece already gone", "pepper red, orange, forest green"),
 ("A mushroom pizza with melted fontina and thyme on a wooden board", "mushroom brown, cream, moss green"),
 ("Hands stretch a round of fresh pizza dough in a cloud of flour, bowls of sauce and cheese waiting", "flour white, tomato red, slate blue"),
 ("Little twists of soft garlic bread, tied like small bows and shiny with butter and parsley, are piled beside a small bowl of marinara", "butter gold, parsley green, tomato red"),
 ("A folded calzone, cut open so ricotta and mozzarella spill out, with red sauce beside it", "golden brown, cream, crimson"),
 ("A pizza with prosciutto and peppery arugula, shavings of parmesan falling on top", "rose pink, arugula green, ivory"),
 ("A chicken and roasted tomato pizza cut into neat slices, steam rising", "amber, cherry tomato red, sage"),
 ("A flat, round cheese pizza with a thin, charred crust slides off a wooden peel, its cheese still bubbling", "ember orange, gold, charcoal"),
 ("An eggplant and ricotta pizza with fresh basil on a round metal tray", "eggplant purple, cream, basil green"),
 ("Two friends pull flat, pointed slices from one big thin-crust pizza, cheese stretching in every direction", "mustard, tomato red, navy")],
"Italian": [
 ("A tall twirl of spaghetti with glossy tomato sauce, fresh basil and one big meatball", "tomato red, basil green, cream"),
 ("A deep dish of lasagna, cut to show its layers, with browned cheese bubbling on top", "brick red, golden brown, ivory"),
 ("Chicken parmigiana under melted mozzarella and bright red sauce, with a side of linguine", "crimson, gold, olive"),
 ("Wide ribbons of pappardelle with slow-cooked meat sauce and a snow of parmesan", "burgundy, warm cream, walnut"),
 ("A bowl of linguine with clams, garlic and parsley, the shells gleaming", "pale gold, parsley green, sea blue"),
 ("Creamy mushroom risotto spreads across a wide plate with shaved parmesan", "cream, mushroom brown, sage"),
 ("Penne in blush vodka sauce with torn basil and cracked pepper", "coral pink, basil green, white"),
 ("Plump ravioli in brown butter with crisp sage leaves", "butter gold, sage green, terracotta"),
 ("Burrata breaks open over ripe tomatoes, with olive oil and toasted bread", "tomato red, milk white, olive green"),
 ("Veal in a lemon and caper sauce with roasted potatoes", "lemon yellow, olive, warm white"),
 ("Orecchiette with sausage and broccoli rabe in a rustic bowl", "deep green, sausage brown, cream"),
 ("A square of tiramisu dusted with cocoa beside two small coffees", "cocoa brown, cream, dusty rose"),
 ("Ribbons of prosciutto, olives, cheeses and grilled bread cover an antipasto board", "rose, olive green, honey gold")],
"American": [
 ("A juicy cheeseburger with melted cheddar, lettuce and tomato on a shiny toasted bun, beside a pile of fries", "cheddar orange, lettuce green, toasted brown"),
 ("A stack of fluffy pancakes with melting butter and syrup running down the sides", "syrup amber, butter yellow, sky blue"),
 ("Sunny-side-up eggs, crisp bacon and golden home fries on a warm plate", "yolk yellow, bacon red, mint"),
 ("A club sandwich cut in four and stacked high with turkey, bacon and tomato", "toast gold, tomato red, lettuce green"),
 ("Crispy fried chicken, golden and craggy, with a biscuit and a dish of slaw", "crisp gold, cabbage purple, cream"),
 ("Eggs Benedict with hollandaise pouring over the top and a runny yolk", "hollandaise yellow, peach, leaf green"),
 ("A bubbling skillet of macaroni and cheese with a crunchy breadcrumb top", "cheddar gold, orange, deep blue"),
 ("A thick BLT on toasted bread, with bacon and ripe tomato spilling out", "tomato red, lettuce green, toast brown"),
 ("Grilled salmon with charred lemon and asparagus on a white plate", "salmon pink, asparagus green, lemon"),
 ("A tall patty melt with caramelized onions on golden rye, cut in half", "rye brown, melted gold, burgundy"),
 ("A big bowl of tomato soup with a grilled cheese sandwich dipping in", "tomato red, golden cheese, teal"),
 ("Roast chicken with crisp skin, mashed potatoes and glossy gravy", "roast gold, cream, forest green"),
 ("French toast with berries and powdered sugar on a blue plate", "berry red, sugar white, cobalt blue"),
 ("A loaded avocado toast with a poached egg and radishes", "avocado green, yolk gold, radish pink"),
 ("Chicken and waffles with syrup dripping from a small pitcher", "waffle gold, syrup amber, plum"),
 ("A steaming omelet folded over peppers, onions and cheese", "egg yellow, pepper red, spring green")],
"Bar": [
 ("Two amber cocktails with orange peel and one big ice cube each clink in the middle", "amber, orange, midnight blue"),
 ("Crispy wings glazed in hot sauce, piled high with celery and blue cheese", "hot orange, celery green, navy"),
 ("Two frosty pints of beer with thick foam beside a basket of golden fries", "beer gold, foam white, bottle green"),
 ("A loaded tray of nachos with melted cheese, jalapeños and sour cream", "cheddar gold, jalapeño green, brick red"),
 ("Three little sliders with melted cheese and pickles on a wooden board", "toasted brown, cheddar orange, pickle green"),
 ("A bartender pours a bright pink cocktail through a strainer into a chilled glass", "hot pink, silver, deep plum"),
 ("Soft pretzels with coarse salt and a pot of warm beer cheese", "pretzel brown, cheese gold, forest green"),
 ("A flight of four small beers, from pale gold to dark stout, lined up on a board", "honey gold, copper, espresso brown"),
 ("A mint-filled mojito and a berry cocktail side by side, beads of water on the glass", "mint green, berry purple, ice blue"),
 ("Fish and chips in crisp golden batter with lemon and tartar sauce", "batter gold, lemon yellow, navy"),
 ("Loaded potato skins with bacon, cheddar and chives", "cheddar orange, chive green, russet"),
 ("A martini with three green olives glows beside a small dish of nuts", "olive green, silver, burgundy")],
"Cafe": [
 ("A latte with a delicate leaf drawn in the foam beside a flaky golden croissant", "coffee brown, pastry gold, dusty blue"),
 ("Fresh croissants tumble from a basket, flakes scattering around them", "butter gold, cream, terracotta"),
 ("A toasted bagel with cream cheese, tomato and crisp cucumber", "toast gold, tomato red, fresh green"),
 ("Blueberry muffins with sugary tops, one broken open and steaming", "blueberry, golden brown, lilac"),
 ("Iced coffee with cream swirling down through the ice", "espresso, cream, bright turquoise"),
 ("A bacon, egg and cheese sandwich on a toasted roll, cut in half", "egg yellow, toast brown, tomato red"),
 ("Cinnamon rolls fresh from the pan with icing melting over them", "cinnamon brown, icing white, rose"),
 ("A slice of layer cake with fluffy frosting and fresh berries", "raspberry, vanilla, mint"),
 ("A turkey and avocado panini with crisp grill marks and melted cheese", "avocado green, toasted gold, brick"),
 ("A tall glass jar of cookies beside two mugs of hot chocolate", "cookie brown, marshmallow white, plum"),
 ("Fruit tarts in shiny rows, topped with strawberries, kiwi and blueberries", "strawberry red, kiwi green, custard yellow"),
 ("Two cappuccinos and a shared slice of lemon cake with two forks", "lemon yellow, coffee brown, sky blue"),
 ("A bowl of yogurt and granola with honey pouring over fresh berries", "berry purple, honey gold, cream"),
 ("Warm loaves of crusty bread, one sliced, with butter melting on top", "crust brown, butter yellow, slate"),
 ("A bright green matcha latte beside a sesame pastry", "matcha green, cream, coral"),
 ("Scones with jam and cream on a tiered plate with a pot of tea", "jam red, cream, sage green")],
"Latin": [
 ("Slow-roasted pork with crackling skin, rice, beans and sweet plantains", "roast gold, plantain orange, leaf green"),
 ("Golden empanadas, one broken open to show its savory filling, with green sauce", "golden brown, cilantro green, red"),
 ("Grilled steak with bright green chimichurri, fried yuca and lime", "chimichurri green, char brown, lime"),
 ("A bowl of rich chicken soup with corn, potato and fresh cilantro", "broth gold, corn yellow, cilantro green"),
 ("Crisp tostones stacked around a bowl of garlic sauce", "plantain gold, cream, palm green"),
 ("A generous plate of stewed chicken, yellow rice, red beans and avocado", "saffron yellow, bean red, avocado green"),
 ("Lomo saltado: seared beef, tomatoes, onions and fries tossed in a hot pan", "tomato red, soy brown, bright yellow"),
 ("A bright ceviche with lime, red onion, corn and sweet potato", "lime green, onion purple, coral"),
 ("Arroz con pollo with peas and roasted peppers, served in its pan", "saffron, pea green, pepper red"),
 ("Fried whole fish with lime, rice and pickled onions", "crisp gold, lime green, sea blue"),
 ("Thick corn arepas split open and filled with cheese and shredded beef", "corn yellow, beef brown, turquoise"),
 ("A tres leches cake with whipped cream and cinnamon, a fork taking the first bite", "milk white, cinnamon, hibiscus pink")],
"Mexican": [
 ("Three street tacos with grilled meat, onion, cilantro and lime on soft corn tortillas", "lime green, corn yellow, chili red"),
 ("Sizzling fajitas with peppers and onions on a hot iron pan, steam rising", "pepper red, orange, emerald"),
 ("A big bowl of guacamole with warm tortilla chips and lime", "avocado green, corn gold, magenta"),
 ("Cheese enchiladas under red chili sauce with crumbled queso and crema", "chili red, cream, turquoise"),
 ("Chicken in dark, glossy mole with sesame seeds and rice", "mole brown, sesame cream, marigold"),
 ("A quesadilla cut in triangles, cheese stretching between the pieces", "melted gold, salsa red, leaf green"),
 ("Two margaritas, one lime and one hibiscus, with salted rims", "hibiscus pink, lime green, cobalt"),
 ("Tacos al pastor with grilled pineapple and pink pickled onion", "pineapple yellow, chili orange, hot pink"),
 ("A hefty burrito cut in half to show rice, beans, meat and salsa", "tortilla tan, bean brown, tomato red"),
 ("Grilled corn rolled in cheese, chili and lime", "corn yellow, chili red, lime"),
 ("Crisp fish tacos with cabbage slaw and a creamy drizzle", "slaw purple, crisp gold, ocean blue"),
 ("Churros dusted with cinnamon sugar beside a cup of dark chocolate", "cinnamon, chocolate brown, papaya orange")],
"Chinese": [
 ("Soup dumplings in a bamboo steamer, one lifted on a spoon, steam curling up", "bamboo tan, jade green, warm red"),
 ("A wok tosses noodles, vegetables and scallions through a burst of flame", "flame orange, scallion green, black"),
 ("Crisp sesame chicken with broccoli and white rice", "honey amber, broccoli green, red"),
 ("Peking-style duck, lacquered and sliced, with thin pancakes and scallions", "lacquer red, scallion green, gold"),
 ("Mapo tofu in glossy red chili oil with scallions", "chili red, tofu cream, jade"),
 ("Pan-fried dumplings with crisp golden bottoms and a small bowl of dipping sauce", "crisp gold, soy brown, teal"),
 ("Fried rice with shrimp, egg and peas piled in a bowl", "egg yellow, pea green, shrimp pink"),
 ("Beef and broccoli in a shiny brown sauce, chopsticks lifting a piece", "soy brown, broccoli green, vermilion"),
 ("Hot and sour soup with egg ribbons, beside crisp spring rolls", "amber, crisp gold, deep green"),
 ("Lo mein lifted high on chopsticks, tangled with vegetables", "noodle gold, carrot orange, ink blue")],
"Japanese": [
 ("A row of glossy nigiri, tuna, salmon and yellowtail, on a dark slate", "salmon orange, tuna red, slate"),
 ("A steaming bowl of ramen with sliced pork, a soft egg and scallions", "broth gold, egg orange, scallion green"),
 ("Colorful sushi rolls with avocado and bright orange roe, neatly lined up", "roe orange, avocado green, black"),
 ("Crisp shrimp tempura standing tall beside a small bowl of dipping sauce", "tempura gold, shrimp pink, indigo"),
 ("A hibachi chef tosses shrimp and vegetables on a hot steel grill as flames leap", "flame orange, steel, leaf green"),
 ("A lacquered box with teriyaki salmon, rice, pickles and salad", "lacquer red, salmon, rice white"),
 ("Chicken skewers over glowing charcoal, brushed with a shiny glaze", "ember red, caramel, charcoal"),
 ("A chirashi bowl with jewel-like cubes of fish over rice", "coral, jade, soft white"),
 ("Thick udon noodles in clear broth with mushrooms and greens", "broth amber, mushroom brown, spinach green")],
"Other": [
 ("A fresh, colorful grain bowl with roasted vegetables, avocado and a drizzle of dressing", "beet pink, avocado green, sweet potato orange"),
 ("Grilled chicken with lemon and herbs over a bright green salad", "lemon yellow, herb green, char brown"),
 ("Small plates to share: crisp potatoes, roasted peppers, olives and warm bread", "pepper red, olive green, gold"),
 ("A hearty sandwich on crusty bread, stacked with roast meat, greens and tomato", "crust brown, tomato red, leaf green"),
 ("A steaming bowl of noodle soup with fresh herbs", "broth gold, herb green, clay red"),
 ("Seared fish on a bed of vegetables with a bright sauce", "sea blue, carrot orange, leaf green"),
 ("A big chopped salad tossed in a wooden bowl, dressing falling from a spoon", "lettuce green, radish pink, corn yellow"),
 ("Roasted vegetables and grilled meat on a wide platter for the table", "roast gold, eggplant purple, tomato red"),
 ("Crispy chicken cutlet with fries and a wedge of lemon", "crisp gold, lemon, teal"),
 ("A rich chocolate dessert with two spoons and fresh raspberries", "cocoa, raspberry, cream")],
"Mediterranean": [
 ("Chicken souvlaki skewers with warm pita, tomatoes and cool tzatziki", "char gold, cucumber green, white"),
 ("A mezze spread: hummus, baba ghanoush, olives, stuffed grape leaves and pita", "tahini cream, olive green, paprika red"),
 ("Lamb kebabs with grilled peppers on fluffy yellow rice", "saffron, pepper red, char brown"),
 ("A gyro stuffed with shaved meat, tomato, onion and creamy sauce", "warm brown, tomato red, sky blue"),
 ("A Greek salad with a thick slab of feta, olives and oregano", "tomato red, feta white, aegean blue"),
 ("Baked moussaka with a golden top, one square lifted out", "golden brown, eggplant purple, cream"),
 ("Shawarma carved into a warm wrap with pickles and garlic sauce", "spice orange, pickle pink, herb green"),
 ("Grilled octopus with lemon, capers and potatoes", "octopus purple, lemon yellow, sea blue"),
 ("Falafel, tabbouleh and hummus on a bright round plate", "crisp brown, parsley green, tahini cream")],
"Indian": [
 ("A long, crisp dosa with coconut chutney and a small bowl of sambar", "crisp gold, coconut white, chili orange"),
 ("Creamy butter chicken with soft naan and basmati rice", "butter orange, cream, coriander green"),
 ("Fragrant biryani in a copper pot, with mint and fried onions", "saffron, mint green, copper"),
 ("Tandoori chicken with charred edges, lemon and sliced red onion", "tandoori red, lemon yellow, purple"),
 ("Kati rolls wrapped around spiced chicken and bright pickled onion", "turmeric yellow, onion pink, leaf green"),
 ("A round thali tray with little bowls of dal, curries, rice and raita", "turmeric, spinach green, brick red"),
 ("Palak paneer, deep green and creamy, with blistered naan", "spinach green, paneer cream, copper"),
 ("Crisp samosas with tamarind and mint chutneys", "golden brown, mint green, tamarind")],
"Asian": [
 ("Pad thai with shrimp, peanuts and lime in a wide bowl", "tamarind orange, lime green, peanut"),
 ("A steaming bowl of noodle soup with herbs, lime and thin slices of beef", "broth amber, herb green, chili red"),
 ("Steamed dumplings and crisp spring rolls to share, with dipping sauces", "jade, crisp gold, plum"),
 ("Crispy duck with greens and a glossy dark sauce", "lacquer brown, bok choy green, gold"),
 ("Fluffy bao buns filled with glazed pork, cucumber and scallion", "bun white, glaze brown, cucumber green"),
 ("Spicy basil chicken with a fried egg over rice", "basil green, yolk yellow, chili red"),
 ("A sizzling stir-fry of shrimp and snap peas in a dark wok", "shrimp pink, pea green, black"),
 ("Coconut curry with vegetables and jasmine rice", "curry gold, coconut white, emerald")],
"Thai": [
 ("Pad thai with shrimp, crushed peanuts, bean sprouts and lime", "tamarind orange, lime green, pink"),
 ("Green curry with basil and bamboo shoots, coconut milk swirling on top", "curry green, coconut white, chili red"),
 ("Tom yum soup with shrimp, lemongrass and mushrooms, steam rising", "chili orange, lemongrass yellow, teal"),
 ("Mango sticky rice with coconut cream and sesame", "mango yellow, coconut cream, leaf green"),
 ("Chicken satay skewers with peanut sauce and cucumber salad", "turmeric gold, peanut brown, cucumber green"),
 ("Drunken noodles with basil and chilies tossed in a flaming wok", "flame orange, basil green, charcoal")],
"French": [
 ("Steak frites with herb butter melting over the top", "steak brown, butter yellow, parsley green"),
 ("French onion soup with a bubbling crust of golden cheese", "gruyère gold, onion brown, navy"),
 ("Mussels in white wine and garlic, with crusty bread for dipping", "mussel blue-black, butter gold, parsley green"),
 ("Crème brûlée, its sugar crust cracking under a spoon", "caramel, custard yellow, violet")],
"Steakhouse": [
 ("A sliced ribeye, pink inside and dark at the edges, with a baked potato", "steak red, char black, cream"),
 ("Surf and turf: a filet and a lobster tail with melted butter", "lobster red, butter gold, forest green")],
"Seafood": [
 ("Oysters on crushed ice with lemon and a small bowl of sauce", "pearl gray, lemon yellow, sea blue"),
 ("A buttery lobster roll with chips on a paper-lined tray", "lobster red, butter yellow, ocean blue"),
 ("Fried clams and fries in a basket with lemon and tartar sauce", "crisp gold, lemon, navy"),
 ("A whole grilled fish with herbs and lemon slices", "silver, herb green, lemon yellow"),
 ("Fish and chips in crunchy golden batter with malt vinegar", "batter gold, pea green, royal blue")],
"Spanish": [
 ("Garlic shrimp sizzling in a clay dish, with crusty bread", "paprika red, shrimp pink, terracotta"),
 ("A jug of sangria full of orange and berries, beside small plates of tapas", "sangria red, orange, olive green")],
"Korean": [
 ("Thin slices of beef sizzle on a tabletop grill, ringed by small dishes of kimchi", "ember orange, kimchi red, sesame"),
 ("A hot stone bowl of bibimbap with bright vegetables and a fried egg", "egg yellow, carrot orange, spinach green")],
"Wine bar": [
 ("Two glasses of red wine beside a board of cheese, grapes and honey", "burgundy, honey gold, sage"),
 ("White wine pours into a glass beside warm olives and grilled bread", "pale gold, olive green, dusk blue")],
"Dessert": [
 ("Two scoops of ice cream in a waffle cone, dripping slightly", "strawberry pink, mint green, waffle gold"),
 ("A sundae with hot fudge, whipped cream and a cherry, two spoons ready", "fudge brown, cherry red, vanilla")],
"Fast food": [
 ("A hot sandwich on a toasted roll, wrapped in plain paper, cheese melting out", "toast brown, cheese gold, red"),
 ("A tray of tacos and fries with small cups of sauce", "corn yellow, tomato red, lime")],
}

# What a name gives away -> its picture. The first match wins.
NAMED = [(re.compile(p, re.I), pic, col) for p, pic, col in [
 ("empanada", "Golden empanadas stacked on a plate, one broken open to show its juicy filling, with green sauce", "golden brown, cilantro green, sunny yellow"),
 ("pupuser|salvador", "Thick, griddled pupusas with melted cheese oozing out, beside tangy cabbage slaw", "corn gold, cabbage pink, leaf green"),
 ("chapin|quetzal", "Guatemalan tamales unwrapped from green leaves, with a warm cup of coffee and sweet bread", "leaf green, masa cream, brick red"),
 ("terra gaucha|rodizio", "Skewers of flame-grilled meat are carved at the table, juices glistening, with bowls of sides around them", "ember orange, char brown, deep green"),
 ("la perle", "Crisp fried pork with spicy pickled slaw, rice and plantains", "crisp brown, chili orange, turquoise"),
 ("teff", "A round platter of injera topped with colorful Ethiopian stews, one hand tearing a piece", "berbere red, lentil gold, collard green"),
 ("poland|polish", "Plump pierogi with browned butter and onions beside grilled kielbasa", "butter gold, sausage red, dill green"),
 ("peruvian|rocoto|nazca", "A bright ceviche with lime, red onion, giant corn and sweet potato", "lime green, onion purple, coral"),
 ("colombia", "Thick corn arepas with melted cheese, beside a plate of grilled steak, egg and plantain", "corn yellow, plantain orange, blue"),
 ("merengue|bachata", "Mashed green plantains with fried cheese, salami and eggs, topped with pink onions", "plantain gold, onion pink, ocean blue"),
 ("maruichi", "Neat triangles of onigiri wrapped in seaweed, beside a bento box with bright pickles and grilled fish", "rice white, salmon, seaweed green"),
 ("falafel", "A pita overflowing with crunchy falafel, tomato, pickles and tahini", "crisp brown, tomato red, parsley green"),
 ("bagel", "A tall stack of fresh bagels, sesame, poppy and everything, one spread thick with cream cheese and salmon", "toasted gold, salmon pink, dill green"),
 ("doughnut|donut", "Freshly glazed doughnuts in rows, one dripping with chocolate, another with bright sprinkles", "chocolate, pink, sky blue"),
 ("hot dog|wienery", "Grilled hot dogs in toasted buns with mustard, onions and relish", "mustard yellow, relish green, red"),
 ("chicken now|hot chicken|chkn|daves", "Crispy fried chicken tenders, deep orange with spice, stacked on bread with pickles", "chili orange, crisp gold, pickle green"),
 ("wings", "Saucy chicken wings piled high, glaze dripping, with celery and dip", "hot orange, celery green, black"),
 ("boston market", "Rotisserie chicken with crisp skin, corn bread, mashed potatoes and gravy", "roast gold, corn yellow, green"),
 ("mac & cheese", "A skillet of macaroni and cheese spirals, golden crust on top, cheese stretching from a spoon", "cheddar gold, orange, deep blue"),
 ("granola", "A bowl of crunchy granola with yogurt, honey and bright berries", "honey gold, berry purple, cream"),
 ("vitality bowls", "An acai bowl topped with banana, berries, coconut and granola", "acai purple, banana yellow, leaf green"),
 ("chopt|salad", "A huge chopped salad of greens, corn, radish and avocado tossed in the air", "lettuce green, radish pink, corn yellow"),
 ("soup", "Three steaming bowls of soup, tomato, lentil and chicken noodle, with crusty bread", "tomato red, lentil gold, herb green"),
 ("pretzel|cretzel", "Hot soft pretzels, twisted and glossy with butter, one dipped in cheese", "pretzel brown, butter gold, teal"),
 ("fish and chips|curbside|hubba", "Fish and chips in crunchy golden batter with lemon", "batter gold, lemon yellow, royal blue"),
 ("lobster|seafood market", "A buttery lobster roll with lemon and chips", "lobster red, butter yellow, ocean blue"),
 ("bbq|bar-b-q|barbecue|smoke", "Smoked ribs and sliced brisket, glossy with sauce, on a tray with corn and pickles", "smoky red, char brown, corn yellow"),
 ("milkshake", "Two tall milkshakes, chocolate and strawberry, with whipped cream and long straws", "strawberry pink, chocolate, mint"),
 ("bubble tea", "Crisp Korean corn dogs, one pulled apart to show stretchy mozzarella, beside a bubble tea with dark pearls", "crisp gold, milk tea brown, pink"),
 ("burger", "A tall cheeseburger with melted cheddar, lettuce and tomato on a shiny toasted bun", "cheddar orange, lettuce green, toasted brown"),
 ("hibachi|kumo", "A hibachi chef tosses shrimp and vegetables on a hot steel grill as flames leap", "flame orange, steel, leaf green"),
 ("ramen|noodle", "A steaming bowl of ramen with sliced pork, a soft egg and scallions", "broth gold, egg orange, scallion green"),
 ("sushi", "A chef's hands set a glossy piece of tuna nigiri on a wooden board beside colorful rolls", "tuna red, avocado green, cedar"),
 ("gelato", "Silver tubs of gelato in swirling peaks, pistachio, berry and chocolate, with a scoop lifted out", "pistachio green, berry, chocolate"),
 ("rolling ice", "Thin curls of rolled ice cream stand in a cup, topped with strawberries", "strawberry pink, cream, turquoise"),
 ("italian ice", "Paper cups of bright Italian ice, lemon, cherry and blue raspberry, on a hot day", "lemon yellow, cherry red, electric blue"),
 ("yogur|handles", "A swirl of frozen yogurt piled with fruit, candy and sprinkles", "berry purple, mango yellow, mint"),
 ("softee|carvel|sunny daes", "A tall swirl of soft-serve in a cone, dipped halfway in chocolate, against a summer sky", "vanilla, chocolate, sky blue"),
 ("cookie|crumbl", "Big warm cookies, one pulled apart so the chocolate stretches, beside cold milk", "cookie gold, chocolate, blush pink"),
 ("chocolat", "Handmade chocolates in neat rows, glossy and decorated, one cut to show its filling", "dark chocolate, gold, raspberry"),
 ("cold stone", "Ice cream is folded with berries and cookie pieces on a cold stone slab", "berry red, cream, slate"),
 ("ice cream|small batch", "Three scoops of ice cream in a glass dish, chocolate, strawberry and pistachio", "chocolate, strawberry pink, pistachio"),
 ("tropi|acai", "Shaved ice and tropical fruit in a tall cup with a paper straw", "mango orange, lime, hot pink"),
 ("bundt|cake|sweets", "Small frosted cakes on stands, one sliced to show pink and white layers", "blush pink, vanilla, gold"),
 ("pastry|patisserie", "A bakery tray of cream puffs, éclairs and fruit tarts", "chocolate, strawberry red, cream"),
 ("panaderia", "Sweet Mexican and Guatemalan breads with pink and yellow sugar tops, beside hot chocolate", "sugar pink, custard yellow, brown"),
 ("bakery|baker", "Warm loaves, rolls and glazed pastries fill a wooden bakery counter, steam rising", "crust brown, butter gold, slate blue"),
 ("roaster|coffee|java", "Coffee pours in a thin stream into a glass pot, beans scattered around it", "espresso, copper, cream"),
 ("beer|brew|taproom|hop &|barrel co|cask|wheel house", "A flight of small beers from pale gold to dark stout, with a pint being poured behind", "honey gold, copper, bottle green"),
 ("tequila", "Two margaritas with salted rims beside lime wedges and small tacos", "lime green, agave blue, sunset orange"),
 ("wine", "Two glasses of red wine beside a board of cheese, grapes and honey", "burgundy, honey gold, sage"),
 ("taco|taqueria|jefe", "Street tacos with grilled meat, onion, cilantro and lime, lined up on a bright tray", "lime green, corn yellow, chili red"),
 ("burrito|picante|chipotle", "A hefty burrito cut in half to show rice, beans, grilled meat and salsa", "tortilla tan, bean brown, tomato red"),
 ("guac", "Avocado, lime and cilantro mashed in a stone bowl, warm chips all around", "avocado green, corn gold, magenta"),
 ("\\bmole\\b", "Chicken in dark, glossy mole with sesame seeds and rice", "mole brown, sesame cream, marigold"),
 ("fried chicken|garden catering|frangos", "Crispy golden chicken bites and fries in a plain paper tray", "crisp gold, ketchup red, sky blue"),
 ("diner|luncheonette", None, None),
 ("loud wraps", "A big grilled wrap cut on the diagonal, stuffed with chicken, greens and sauce", "tortilla tan, leaf green, orange"),
 ("maestro|sandwich|deli|soprano", "A towering deli sandwich on crusty bread, stacked with cured meat, cheese and peppers", "crust brown, cured red, mustard yellow"),
 ("buffet|wok|kung fu", "A wok tosses noodles, vegetables and shrimp through a burst of flame", "flame orange, scallion green, black"),
]]

# Where it happens -> (scene, one more color). Kept general, so it never describes a real room.
SCENES = {
"dinner": [("It sits on a candlelit table for two, with hands reaching in from both sides.", "candle gold"), ("Behind it, a couple leans close and laughs under a low hanging lamp.", "deep plum"), ("A cook sets it down on the pass, the busy kitchen glowing behind.", "copper"),
 ("Seen from straight above, it fills a dark wooden table set for friends.", "dark walnut"), ("Rain runs down the window beside it, and the city lights blur outside.", "rainy blue"), ("Friends raise their glasses around it at a crowded, cheerful table.", "warm amber"),
 ("It takes up nearly the whole picture, close enough to see the steam and shine.", "deep shadow green"), ("Evening light falls across it through a tall window with leafy plants.", "leaf shadow green"), ("On a small sidewalk table, it waits between two people on a summer night.", "twilight violet"), ("A waiter carries it on a raised hand through a warm, busy room.", "burnt sienna")],
"day": [("Morning sun pours across the counter and lights it from the side.", "morning gold"), ("Two friends share it at a small window table, coats over their chairs.", "sky blue"), ("Seen from straight above, it sits on a pale table with two napkins and two drinks.", "soft teal"), ("Hands pass it across a busy counter while the next person waits.", "warm coral"),
 ("It takes up nearly the whole picture, close enough to see every crumb and shine.", "deep green"), ("A cook adds the last touch, sleeves rolled up, at a tidy counter.", "slate blue"), ("On a park bench, two people unwrap it together under autumn trees.", "autumn orange"), ("Behind it, shelves of jars and plants glow in soft light.", "sage"), ("A couple shares it at a sunny sidewalk table, a bicycle leaning nearby.", "butter yellow"), ("It sits at the end of a long counter with a row of round stools.", "mint")],
"night": [("It sits on a polished bar, with bottles glowing softly behind.", "whiskey amber"), ("Friends lean in around it, laughing, in a dim and lively room.", "midnight blue"), ("Behind it, a small band plays under colored lights.", "electric violet"), ("Two people on a first date share it at the corner of the bar.", "ruby"),
 ("Strings of lights glow above it on a warm summer night.", "festoon gold"), ("It takes up nearly the whole picture, lit by a single lamp.", "deep teal"), ("A bartender slides it across the bar with a grin.", "copper"), ("Seen from above, it sits among glasses, cards and reaching hands.", "bottle green")],
}
WHEN = {**{k: "day" for k in ("Cafe", "Dessert", "Fast food")}, **{k: "night" for k in ("Bar", "Wine bar")}}


def ideas(places):
    """[{id, name, cuisine}] -> {id: (picture, colors)}, spreading dishes and scenes out so neighbors look different."""
    out, used, pairs, scenes = {}, {}, set(), {}
    order = lambda *x: hashlib.sha256(" ".join(map(str, x)).encode()).hexdigest()
    for p in sorted(places, key=lambda p: order(p["id"])):
        hit = next(((pic, col) for rx, pic, col in NAMED if rx.search(p["name"])), None) if p["cuisine"] != "Korean" or "bubble" in p["name"].lower() else None
        when = WHEN.get(p["cuisine"], "dinner")
        if hit and hit[0] is None:  # diners get all-day comfort food in daylight
            hit, when = None, "day"
        if hit and used.get(hit[0], 0) >= 8: hit = None  # enough of those, so go by the type of food
        options = [hit] if hit else FOOD.get(p["cuisine"], FOOD["Other"])
        dish = min(options, key=lambda d: (used.get(d[0], 0), order(p["id"], d[0])))
        scene = min(SCENES[when], key=lambda s: ((dish[0], s[0]) in pairs, scenes.get(s[0], 0), order(p["id"], s[0])))
        used[dish[0]], scenes[scene[0]] = used.get(dish[0], 0) + 1, scenes.get(scene[0], 0) + 1
        pairs.add((dish[0], scene[0]))
        out[p["id"]] = (f"{dish[0]}. {scene[0]}", ", ".join(c for c in dish[1].split(", ") if c not in scene[1]) + f" and {scene[1]}")
    return out
