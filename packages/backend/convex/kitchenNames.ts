/**
 * Made-up names for visitors, such as "Smoky Paprika". 120 × 120 words give
 * 14,400 names. Two visitors may share one: accounts are told apart by id.
 */
const words = (list: string) => list.trim().split(/\s+/);

export const ADJECTIVES = words(`
  Airy Aromatic Baked Balmy Bouncy Braised Breezy Bright Brisk Bubbly
  Buttery Candied Charred Cheerful Cheesy Chewy Chilled Chunky Citrusy Clever
  Cosmic Cozy Creamy Crisp Crispy Crunchy Curious Dainty Dapper Daring
  Dashing Deglazed Dreamy Drizzled Dusky Eager Earthy Fancy Fearless Fiery
  Fizzy Flaky Fluffy Folded Fragrant Fresh Frosted Fruity Gentle Gingery
  Glazed Golden Gooey Grilled Happy Hearty Herby Honeyed Humble Jammy
  Jolly Juicy Keen Kneaded Lavish Lemony Lively Lucky Luscious Marbled
  Mellow Merry Mighty Mild Minty Nimble Nutty Peppery Perky Pickled
  Piquant Plucky Plump Poached Proofed Quick Quirky Roasted Rosy Rustic
  Saucy Savory Seared Silky Simmered Sizzling Slurpy Smoky Snappy Snug
  Sparkly Spicy Sprightly Steamy Sticky Sugared Sunny Sweet Tangy Tender
  Toasted Toasty Tossed Velvety Vivid Whipped Whisked Wild Zesty Zippy
`);

export const NOUNS = words(`
  Almond Anchovy Apricot Artichoke Arugula Asparagus Aubergine Avocado Bagel Baguette
  Basil Bean Beetroot Biscuit Blini Blueberry Brioche Broccoli Brownie Bulgur
  Burrito Cabbage Cannoli Caper Cardamom Carrot Cashew Cauliflower Celery Chanterelle
  Chard Cherry Chestnut Chickpea Chive Churro Cinnamon Clove Coconut Coriander
  Courgette Couscous Crepe Croissant Crouton Crumpet Cucumber Cumin Cupcake Date
  Dill Donut Dumpling Eclair Edamame Falafel Fennel Fig Focaccia Frittata
  Garlic Gherkin Ginger Gnocchi Gooseberry Granola Grape Guava Hazelnut Honeycomb
  Kale Kiwi Kohlrabi Kumquat Lasagne Leek Lemon Lentil Lime Lychee
  Macaron Mango Marjoram Meatball Melon Meringue Miso Muffin Mushroom Mustard
  Noodle Nutmeg Olive Onion Orange Oregano Pancake Papaya Paprika Parsley
  Parsnip Peach Peanut Pear Pepper Pesto Pickle Pierogi Pistachio Plum
  Pretzel Pumpkin Quince Radish Raisin Raspberry Ravioli Rhubarb Risotto Rosemary
`);

const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

export const kitchenName = () => `${pick(ADJECTIVES)} ${pick(NOUNS)}`;
