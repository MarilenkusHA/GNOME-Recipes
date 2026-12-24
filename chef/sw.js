'use strict';
// A version identifies the complete shell. Never reuse this cache name for changed shell bytes.
const ROOT=new URL('./',self.location.href);
const CACHE='gnome-chef-pwa-shell-v90', PUBLIC='gnome-chef-pwa-public-v90';
const OLD=['gnome-chef-pwa-shell-v89','gnome-chef-pwa-public-v89','gnome-chef-pwa-shell-v88','gnome-chef-pwa-public-v88','gnome-chef-pwa-shell-v87','gnome-chef-pwa-public-v87','gnome-chef-pwa-shell-v86','gnome-chef-pwa-public-v86','gnome-chef-pwa-shell-v85','gnome-chef-pwa-public-v85','gnome-chef-pwa-shell-v84','gnome-chef-pwa-public-v84','gnome-chef-pwa-shell-v83','gnome-chef-pwa-public-v83','gnome-chef-pwa-shell-v82','gnome-chef-pwa-public-v82','gnome-chef-pwa-shell-v55','gnome-chef-pwa-public-v55','gnome-chef-pwa-shell-v81','gnome-chef-pwa-public-v81','gnome-chef-pwa-shell-v80','gnome-chef-pwa-public-v80','gnome-chef-pwa-shell-v79','gnome-chef-pwa-public-v79','gnome-chef-pwa-shell-v78','gnome-chef-pwa-public-v78','gnome-chef-pwa-shell-v77','gnome-chef-pwa-public-v77','gnome-chef-pwa-shell-v76','gnome-chef-pwa-public-v76','gnome-chef-pwa-shell-v75','gnome-chef-pwa-public-v75','gnome-chef-pwa-shell-v74','gnome-chef-pwa-public-v74','gnome-chef-pwa-shell-v73','gnome-chef-pwa-public-v73','gnome-chef-pwa-shell-v72','gnome-chef-pwa-public-v72','gnome-chef-pwa-shell-v71','gnome-chef-pwa-public-v71','gnome-chef-pwa-shell-v70','gnome-chef-pwa-public-v70','gnome-chef-pwa-shell-v69','gnome-chef-pwa-public-v69','gnome-chef-pwa-shell-v68','gnome-chef-pwa-public-v68','gnome-chef-pwa-shell-v67','gnome-chef-pwa-public-v67','gnome-chef-pwa-shell-v66','gnome-chef-pwa-public-v66','gnome-chef-pwa-shell-v65','gnome-chef-pwa-public-v65','gnome-chef-pwa-shell-v64','gnome-chef-pwa-public-v64','gnome-chef-pwa-shell-v63','gnome-chef-pwa-public-v63','gnome-chef-pwa-shell-v62','gnome-chef-pwa-public-v62','gnome-chef-pwa-shell-v61','gnome-chef-pwa-public-v61','gnome-chef-pwa-shell-v60','gnome-chef-pwa-public-v60','gnome-chef-pwa-shell-v59','gnome-chef-pwa-public-v59','gnome-chef-pwa-shell-v58','gnome-chef-pwa-public-v58','gnome-chef-pwa-shell-v57','gnome-chef-pwa-public-v57','gnome-chef-pwa-shell-v56','gnome-chef-pwa-public-v56','gnome-chef-pwa-shell-v54','gnome-chef-pwa-public-v54','gnome-chef-pwa-shell-v48','gnome-chef-pwa-public-v48','gnome-chef-pwa-shell-v46','gnome-chef-pwa-public-v46','gnome-chef-pwa-shell-v44','gnome-chef-pwa-public-v44','gnome-chef-pwa-shell-v42','gnome-chef-pwa-public-v42','gnome-chef-pwa-shell-v40','gnome-chef-pwa-public-v40','gnome-chef-pwa-shell-v38','gnome-chef-pwa-public-v38','gnome-chef-pwa-shell-v36','gnome-chef-pwa-public-v36','gnome-chef-pwa-shell-v34','gnome-chef-pwa-public-v34','gnome-chef-pwa-shell-v32','gnome-chef-pwa-public-v32','gnome-chef-pwa-shell-v30','gnome-chef-pwa-public-v30','gnome-chef-pwa-shell-v28','gnome-chef-pwa-public-v28','gnome-chef-pwa-shell-v27','gnome-chef-pwa-public-v27','gnome-chef-pwa-shell-v26','gnome-chef-pwa-public-v26','gnome-chef-pwa-shell-v25','gnome-chef-pwa-public-v25','gnome-chef-pwa-shell-v24','gnome-chef-pwa-public-v24','gnome-chef-pwa-shell-v23','gnome-chef-pwa-public-v23','gnome-chef-pwa-shell-v21','gnome-chef-pwa-public-v21','gnome-chef-pwa-shell-v22','gnome-chef-pwa-public-v22','gnome-chef-pwa-shell-v20','gnome-chef-pwa-public-v20','gnome-chef-pwa-shell-v19','gnome-chef-pwa-public-v19','gnome-chef-pwa-shell-v18','gnome-chef-pwa-public-v18','gnome-chef-pwa-shell-v17','gnome-chef-pwa-public-v17','gnome-chef-pwa-shell-v16','gnome-chef-pwa-public-v16','gnome-chef-pwa-shell-v15','gnome-chef-pwa-public-v15','gnome-chef-pwa-shell-v14','gnome-chef-pwa-public-v14','gnome-chef-pwa-shell-v13','gnome-chef-pwa-public-v13','gnome-chef-pwa-shell-v12','gnome-chef-pwa-public-v12','gnome-chef-pwa-shell-v11','gnome-chef-pwa-public-v11','gnome-chef-pwa-shell-v10','gnome-chef-pwa-public-v10','gnome-chef-pwa-shell-v9','gnome-chef-pwa-public-v9','gnome-chef-pwa-shell-v8','gnome-chef-pwa-public-v8','gnome-chef-pwa-v3','gnome-chef-pwa-shell-v4','gnome-chef-pwa-public-v4','gnome-chef-pwa-shell-v5','gnome-chef-pwa-public-v5','gnome-chef-pwa-shell-v6','gnome-chef-pwa-public-v6','gnome-chef-pwa-shell-v7','gnome-chef-pwa-public-v7'];
const CORE=['./art/profile-parity.css','./profile-about.webp','./profile-account.webp','./profile-avatar-frame.webp','./profile-count-badge.webp','./profile-family-art.webp','./profile-favorites.webp','./profile-footer-left.webp','./profile-footer-right.webp','./profile-gnome-review.webp','./profile-hat.webp','./profile-house.webp','./profile-identity-olive.webp','./profile-invite.webp','./profile-my-notes.webp','./profile-notebook.webp','./profile-notes.webp','./profile-olive-left.webp','./profile-olive-right.webp','./profile-pencil.webp','./profile-personal-recipes.webp','./profile-settings.webp','./profile-shopping.webp','./profile-view-history.webp','./art/workspace-parity.css','./art/visual-parity.css','../download/chef.webp','../download/family-cooking.webp','./family-dinner.webp','./art/quick-bell.mp3','./art/quick-ingredients.css','./art/quick-basket.webp','./art/cooking-reading.css','./art/cook-lcd-short-active.png','./art/cook-lcd-short-expired.png','./art/cook-lcd-long-active.png','./art/cook-lcd-long-expired.png','./art/cook-timer-button.webp','./art/cook-character-tip.webp','./art/cook-character-waiting.webp','./art/cook-character-warning.png','./art/cook-character-success.webp','./art/method-dialog.css','./art/method-knead_manual.webp','./art/method-knead_mixer.webp','./art/method-breadmaker.webp','./art/method-air_fryer.webp','./art/method-oven.webp','./art/method-frying_pan.webp','./art/method-multicooker.webp','./art/method-steamer.webp','./art/method-pot.webp','./art/method-grill.webp','./art/method-microwave.webp','./art/method-no_heat.webp','./art/recipe-page.css','./art/recipe-product-ingredients-water.webp','./art/recipe-product-ingredients-milk.webp','./art/recipe-product-ingredients-butter.webp','./art/recipe-product-ingredients-salt.webp','./art/recipe-product-ingredients-sugar.webp','./art/recipe-product-ingredients-flour.webp','./art/recipe-product-ingredients-yeast.webp','./art/recipe-product-ingredients-vegetable_oil.webp','./art/recipe-product-ingredients-chicken.webp','./art/recipe-product-ingredients-prunes.webp','./art/recipe-product-ingredients-cheese.webp','./art/recipe-product-ingredients-sour_cream.webp','./art/recipe-product-ingredients-garlic.webp','./art/recipe-product-ingredients-mustard.webp','./art/recipe-product-ingredients-spices.webp','./art/recipe-product-ingredients-walnuts.webp','./art/recipe-product-ingredients-eggs.webp','./art/recipe-product-ingredients-pork.webp','./art/recipe-product-ingredients-soy_sauce.webp','./art/recipe-product-ingredients-honey.webp','./art/recipe-product-ingredients-dry_pasta.webp','./art/recipe-product-ingredients-shrimp.webp','./art/recipe-product-ingredients-cream.webp','./art/recipe-product-ingredients-teriyaki.webp','./art/recipe-product-ingredients-rice.webp','./art/recipe-product-product_icons-mayonnaise.webp','./art/recipe-product-product_icons-roe.webp','./art/recipe-product-product_icons-crab_sticks.webp','./art/recipe-product-ingredients-fish.webp','./art/recipe-product-product_icons-nori.webp','./art/recipe-product-product_icons-kefir.webp','./art/recipe-product-ingredients-onion.webp','./art/recipe-product-ingredients-potato.webp','./art/recipe-product-ingredients-tomato.webp','./art/recipe-product-ingredients-carrot.webp','./art/recipe-product-ingredients-greens.webp','./art/recipe-product-ingredients-mushrooms.webp','./art/recipe-product-ingredients-beef.webp','./art/recipe-product-ingredients-lemon.webp','./art/recipe-product-ingredients-tomato_paste.webp','./art/catalog.css','./art/catalog-breakfast.webp','./art/catalog-drinks.webp','./art/catalog-baking.webp','./art/catalog-main_dishes.webp','./art/catalog-soups.webp','./art/catalog-salads.webp','./art/catalog-meat.webp','./art/catalog-seafood.webp','./art/catalog-pasta.webp','./art/catalog-desserts.webp','./art/catalog-air_fryer.webp','./art/catalog-bread_maker.webp','./art/catalog-steamer.webp','./art/catalog-mixer.webp','./art/catalog-oven.webp','./art/catalog-frying_pan.webp','./art/card-frames.css','./art/card-frame-v1.png','./art/card-frame-v11.png','./art/card-frame-featured.png','./art/cook-quiet-gnome.png','./art/home-timer-small.png','./art/home-timer-olive-left.png','./art/home-timer-olive-right.png','./art/home-family-olive.png','./art/home-soups.png','./art/home-main-dishes.png','./art/home-salads.png','./art/home-baking.png','./art/home-desserts.png','./art/home-cookbook.png','./art/home-timer.png','./art/home-pantry.png','./art/home-calculator.png','./art/home-next.png','./art/home-featured-olive.png','./art/home-timer-main.png','./art/home-family.png','./art/home-footer.png','./art/header-home.webp','./art/header-profile.webp','./art/paper-mirror.png','./art/olive-left.png','./art/olive-right.png','./art/nav-home.png','./art/nav-recipes.png','./art/nav-cook.png','./art/nav-plan.png','./art/nav-profile.png','./art/nav-shopping.png','./art/bell.png','./art/settings.png','./art/footer-divider.png','./art/chef_hat.png','./art/MarckScript-Regular.ttf','./','./index.html','./chef.css','./family-v2.css','./chef.js','./manifest.webmanifest'];
/* BEGIN CORE DIGESTS */
const CORE_SHA256={
  "./art/profile-parity.css": "7c0bdcda0dee7719393dd5d87ad70852bd92a4fbfd04a15f74b2a920e3e9125c",
  "./profile-about.webp": "53ded1227b5763ebe62b85bc69b84d62e850c90003d93b2c28e533f2b67531ee",
  "./profile-account.webp": "a128a21d1f71a585daaf98f30e0181e95a1cdfdd439b963e0a885e71b0cd676c",
  "./profile-avatar-frame.webp": "a3030f18a2801d21ca8aee2536d41817e4d66a116f9697d5d6a3200f9ebeb15a",
  "./profile-count-badge.webp": "18b4c6acb5507ae1c3e4ddd70cc4fc463f26a5fa162ae36846db2320b0d5f242",
  "./profile-family-art.webp": "42cc6ed4b4802290c871a81100e0e5699733260b53e2ab9ae3f7a7c103e7b29d",
  "./profile-favorites.webp": "9751e70866a7e1f0c2874b6935309b40a2d6c45daac3c128c45f7249bcb66e1a",
  "./profile-footer-left.webp": "1dea6358b1a8824a5b2681054d9b78ee7c7117bce206675ef2f46b17c8e64374",
  "./profile-footer-right.webp": "f4e0bc7bd4192a5307017d27198e7639da4cd4204f1640b14f4603ad8ccab326",
  "./profile-gnome-review.webp": "a67359f119b67f6e884626c1ef297463a6917901e5558ae0cef8c15509d9045f",
  "./profile-hat.webp": "d6b693a2b1d6dfddd5e6ec43d0b5b9c1a7a6688b7e12025631a711a49dc35c36",
  "./profile-house.webp": "9d1b4a890cd2f2697f49bae131f97f00efc7290dafd9251a0a2598ae438192f7",
  "./profile-identity-olive.webp": "c0b1276cffd2cbeda79fd1ce4c9e86ad149bfb7926f4f953c8959d51d18ef932",
  "./profile-invite.webp": "06def1f7bdedf977084b87fa590f30cdce22e0cf0c9df16b25b2aca5c56e6683",
  "./profile-my-notes.webp": "3373d281115f00c56680f19be534c202ea5ce118028373937fbdb49ff7d4ec76",
  "./profile-notebook.webp": "d4935d017c2f9a9bf962999eb2ff0eb90e23bdd0a0bcbe8e646d4922520c1d91",
  "./profile-notes.webp": "3fc4896afa58b35c7f09609cb2185ad5c0eaf4c1526042e768dbd787adc6d966",
  "./profile-olive-left.webp": "9cbed1682be903223839bbe858ab577b6c4de8f9fb4d2c3ec2f14790d751e4d9",
  "./profile-olive-right.webp": "6bc1df85f8eae04184c97dcc9aa7fb1a3eaee542ad7a32dcef43e8c725defed3",
  "./profile-pencil.webp": "01552a4b3a58ec5d0eb90c67adb7a772360b20337e851dcb7dbc9c925938dd81",
  "./profile-personal-recipes.webp": "063e280fd54489a4c07d29fd5f921ffc31e75b9d2d9ec2355b528e1a9c56cf0d",
  "./profile-settings.webp": "c120e79d48710582a5780c57d295c4857e2d90596470e3dd7638d59de86e64e6",
  "./profile-shopping.webp": "fbfc85ef0f049a2f157dc6c26ba8c78747ad52344def5a3fd203a7ff8ae2cf35",
  "./profile-view-history.webp": "47bfc7983b1466b061ccce8697680f130b431a73fb2005a89e50b620b739a79c",
  "./art/workspace-parity.css": "d714d44133162c848673c9cf6b7ccd34db7ee4bdb8f2a28492163b04d17fe6c2",
  "./art/visual-parity.css": "c37bd2ddffddb54e4c74f807e7465582e31c751dd6fbebbb173a4ee9db8edc57",
  "../download/chef.webp": "9d4b4ea7a1c2f593d44b66cec6cb084cfe6769154386551be0b7ae2766f9f236",
  "../download/family-cooking.webp": "529bd1f02db99c78d0f3bcec3800fd5c6c66f80480f7fe3150f9d39b1c25c694",
  "./family-dinner.webp": "ecbb4924bac5928c2e1c337807db7e6ab395c8fc943de003f88d6dc6ec1ec088",
  "./art/quick-bell.mp3": "5ff55588ff470c06a6c46310f76abb44b945eedf99cb5e9fb0be120796463691",
  "./art/quick-ingredients.css": "4b71c174ef829ff5475a3f02393b7488a1a22ec0cb120cbb1a102f3e1e69be7a",
  "./art/quick-basket.webp": "27d019e0d0a814624980b937082d35d57cce7e0196b40c59d42c5607e5077e92",
  "./art/cooking-reading.css": "8c3ed22bddc28d3aade39388cdd5a55a7f0c0026e494987ea711b53f35e0f444",
  "./art/cook-lcd-short-active.png": "a2e30db5eaa999ebc1b9682e2cebd0a9d52341accad13b3d92e05cfcd098be20",
  "./art/cook-lcd-short-expired.png": "6eb6023342ea5cd6c8ea11d4064b4ecc6271fb9dc398ebf6ddfdccf28c6ee0f6",
  "./art/cook-lcd-long-active.png": "2adbd8e1880f7602b84652d980eac32b1b62f62afcce7a46693fce7e4fd490f1",
  "./art/cook-lcd-long-expired.png": "5650d99adc7def7ddbad5e5a80805cd0b31698cca5560c080ef74dc9528f2a0a",
  "./art/cook-timer-button.webp": "84d0b37aeb73cec2786ea09f1555558e511d9dcf404a4534a03a0b188834f889",
  "./art/cook-character-tip.webp": "6b2a335c6893adc1b1f1ee8b3c6cb616f0d3e2f41234490a18e7ed460d4cf0b4",
  "./art/cook-character-waiting.webp": "c60ba99a4a9b2992fd7c655c27861b07cebd49fd00cbb1e8265313636c9854e0",
  "./art/cook-character-warning.png": "4cd3bc5fc34a7c40dd8987dd2b4b050f96119acdf4e0338e7920aca80e183b6a",
  "./art/cook-character-success.webp": "a2080e99be44afec9b28c5c1871726a2a7a513dff4b6b157d97ec9a828a5e1ca",
  "./art/method-dialog.css": "aba27941283d0a6d3a6c462a7aa529c3b6b185b6e7f2e0ec0e888edf5a7b569b",
  "./art/method-knead_manual.webp": "8315abae7ff422bd401deab28697752c5f41f9072d78d4ee264efc5594562c14",
  "./art/method-knead_mixer.webp": "1689d1f7e3d751f4f291d7a517fb2d3fe7c947f23835be61653428a9832651f0",
  "./art/method-breadmaker.webp": "c425b52de011aec45338171ec374b46a61933375021510c16bf781ab60cf519e",
  "./art/method-air_fryer.webp": "6d668ab2fe47536fcc4e2f6a9b7f239e03f82f844d5ab1fb8edfc934fac02360",
  "./art/method-oven.webp": "95b18b942a39b1e225d1700c4a6d726c1c6a6418b2ea8532b51fcd26ed24f79f",
  "./art/method-frying_pan.webp": "5418327ccaa5560c5cf093b7bbb74d4fba9adf3f726b90ad98013eafb5cf386b",
  "./art/method-multicooker.webp": "853a3729719c94bb8ad70c5903d0e6099855ea68946575959f31eaf79168ea02",
  "./art/method-steamer.webp": "4b071ef62e8f8cd2351c070f946cdec2a39f89825126cdf03aae8e682912c1a2",
  "./art/method-pot.webp": "874caf4ec6d555c634a14fc0a203d3f25f58c312c77bd3a00025c47b7caff70b",
  "./art/method-grill.webp": "070a78c6d43d83c5d3c24dce37a4669c86d3dabf239dbf7ba8342556ef158ea3",
  "./art/method-microwave.webp": "e3b9d97bcb4fb109667b11f3a5fdf8bc59e8d2b95b5e8ca26626a12732920c90",
  "./art/method-no_heat.webp": "f545724a018b7a26dadc637a26a75fcc2d83594a4675acaf73ed54f2953880a9",
  "./art/recipe-page.css": "8ecc48605c92c3f17e6cb8bc725ab9bfbac74445916764e50b4bc8c1f7df34eb",
  "./art/recipe-product-ingredients-water.webp": "dc3e677fab7f05029b5169313151fce41fcc58822cec13d1d7f96d4f68839027",
  "./art/recipe-product-ingredients-milk.webp": "9d4dcbc76abd6089fe712f23b32548e0f412274ee5a70c6193499f12d6149bf5",
  "./art/recipe-product-ingredients-butter.webp": "67de67403afa08684e55120b0241c830995c1f86be818321349ee2b770b889a3",
  "./art/recipe-product-ingredients-salt.webp": "40677624d0814986950956eda14bed8ab2bceb1be28c65527ce23a428ce731bd",
  "./art/recipe-product-ingredients-sugar.webp": "369ed7d993d9e842ff74df200412cfa1da7763c2eef748052b53dee378fe2268",
  "./art/recipe-product-ingredients-flour.webp": "5c439cad53f593b1ee3bff8fbff4b7038347746a1f1aa40e81bfdf8806cc5622",
  "./art/recipe-product-ingredients-yeast.webp": "2adcf1356aa9ea672a75035e7953a373318cb2ebc9e30b8e8fc7c2b083614240",
  "./art/recipe-product-ingredients-vegetable_oil.webp": "87ccf495361099982d928f0d4b711073264a03e05abdb5503f965917bbabb7ed",
  "./art/recipe-product-ingredients-chicken.webp": "824a44ac368267068ad0becb4cca20bd20dabda027565be73edc42b420c24e85",
  "./art/recipe-product-ingredients-prunes.webp": "255cf45d4be303d93006c376c98950e9c2f55490bc1cd90dc7929fe474e5d9ee",
  "./art/recipe-product-ingredients-cheese.webp": "903135c13d2854a46dfe1aaedb8b7c38d7c6c116def85f48349335739552ca87",
  "./art/recipe-product-ingredients-sour_cream.webp": "7a44df2382d37435e647ee342a66234a48eb7c09e3632f092c3a34ebf5dbf98b",
  "./art/recipe-product-ingredients-garlic.webp": "06b3f454ab6ce395df0db1a7de735797ed4550b30874ab898bfdc5e60051b1d8",
  "./art/recipe-product-ingredients-mustard.webp": "2007c9558e2948511d7b053ef991a66d6511d17fe4a70046e51c957771af4dcb",
  "./art/recipe-product-ingredients-spices.webp": "83c31d3c5ad686eb9e5776415be7ebcbf01ffbc2f413ef8f2e3f114d68b19c48",
  "./art/recipe-product-ingredients-walnuts.webp": "bc8264a9a3fba5fcc96b2878377891f33f2ee988a623a0594069d7451419f548",
  "./art/recipe-product-ingredients-eggs.webp": "59e2137342eb18caf73b25c3ac65da82827be8f1c4680a0d6a2d1e20f2119983",
  "./art/recipe-product-ingredients-pork.webp": "7f42bbf7426a4bebccc2209a22e8567b2b478067aee32d69c5e399488c3b1477",
  "./art/recipe-product-ingredients-soy_sauce.webp": "06166cc0fea63f832b3d21b9d19fc6438b173a62701aa83285157218b4cc5eb5",
  "./art/recipe-product-ingredients-honey.webp": "dfc1ede1df74ef3e525b07066c8d5f25c10e2af24f62aae44545a928959228df",
  "./art/recipe-product-ingredients-dry_pasta.webp": "cd7a4171fb7a398aa3bf02a43aead78364917603f6f7366c3be1b117e6c9cfb6",
  "./art/recipe-product-ingredients-shrimp.webp": "700c27fe37ae248c44875b8aa61cd99ed15e5969e86740c0d53d1c54fd47ef59",
  "./art/recipe-product-ingredients-cream.webp": "c4efdc1f96c6d877399311f9499429a82c1aaed5d6e245f03a6b0e24834fccdf",
  "./art/recipe-product-ingredients-teriyaki.webp": "e3ec4cd93a69bbd0feb7e04dd0648136a08986d042f67d6605db72a50df15b8f",
  "./art/recipe-product-ingredients-rice.webp": "5533480a8846961de8ea960b20dc3dce21e258d5384a496c7fe5963003bb2100",
  "./art/recipe-product-product_icons-mayonnaise.webp": "d96f3b74a8c44ca9b3c06872b3fddc9c050e5676d50c45445cb8f6716ca1c44a",
  "./art/recipe-product-product_icons-roe.webp": "439bf9ba2c913ec98a67f5f3e0185e7349e5e23cbb68cf8e2eac165e85bf0ee7",
  "./art/recipe-product-product_icons-crab_sticks.webp": "f45ba2c4b6d79f989c219b5d304bf12750acd428780b76ea5a7588a7646e396d",
  "./art/recipe-product-ingredients-fish.webp": "e05fce96514157dedba0f98fe3b6cd2e1be66c99dd9418394e1ce5b1457d950c",
  "./art/recipe-product-product_icons-nori.webp": "987375ce7cf44352d92191d54c2e1d8485b8fdba2590150a8b699d11784b3295",
  "./art/recipe-product-product_icons-kefir.webp": "9c2c9c80dadaf1bca247520446ff2626b278ba478c83f4f95282a575d4bb91f5",
  "./art/recipe-product-ingredients-onion.webp": "d729a7fb3ca63facab57f541b77abba329903b74de643912ce866ab4b0834caf",
  "./art/recipe-product-ingredients-potato.webp": "a680d280e1b7d69cb396ee8e470a66e3e0bd19652bdc4b80abfc5b760209cddc",
  "./art/recipe-product-ingredients-tomato.webp": "14a57bb59672980bd01b6191962abd00379aa9d8c95dfb7c5d3dcaa2fcd6ee9e",
  "./art/recipe-product-ingredients-carrot.webp": "401229e7070ef4a88cf35d677e643656b38dc24844bd425bec09381aed0acbc8",
  "./art/recipe-product-ingredients-greens.webp": "1a1656d95e7c22a5a6d06050bd47c0d654aa71483dc8b1e38b53286c9bef94bd",
  "./art/recipe-product-ingredients-mushrooms.webp": "c0ce3780946f7896b8a2debef974173189eadab0783a66fe6076c3d1d78f22ed",
  "./art/recipe-product-ingredients-beef.webp": "82f6ec59862ecc7505fb528f9caa2717ae3fc3700da3d746f2e89bfb6ace260e",
  "./art/recipe-product-ingredients-lemon.webp": "70dbff00579fbc5fe9e162b111dc61a792b6f240f9999be2ea1dee0a5b32721f",
  "./art/recipe-product-ingredients-tomato_paste.webp": "c6e1f151f98adc8c38da14209ff1501555691698406ff096b4eca8f54526dc1e",
  "./art/catalog.css": "63497670a3a8fabf34c7e34dd3f258bba9c96ba59a9b1c2a5d09ba7d476c56e1",
  "./art/catalog-breakfast.webp": "ef731cd55b9643150d29c769af033e07a6d7e9d64be69fd8281c16aba12f93ba",
  "./art/catalog-drinks.webp": "f690111fa789a544b69d811552d7f5a536aac0e4f1dee47b0650287559448eb0",
  "./art/catalog-baking.webp": "43df906831bb253e33c77df61228f39c438cf08727f64522f6cc4ef0581d07f8",
  "./art/catalog-main_dishes.webp": "fcd205a8943acfa542bb2cb9f78df9c44d9b32236a335bc1a7dba46a7426effb",
  "./art/catalog-soups.webp": "73e4fb846d1d54930d4c9bf116019aa5092e1d218850cdfb2dcacb5b330ebf21",
  "./art/catalog-salads.webp": "c5bb5909022412d43c366b27179b48e898352d344d1e9fc3c813e3f5c902c625",
  "./art/catalog-meat.webp": "714e5b44c5a35460b5e3908b324edfc461d8e979025d96e4034c3c1171e86b65",
  "./art/catalog-seafood.webp": "317f0211263be873114f07666a1327cbdb1815b3b6f05838fddfed8a8839e419",
  "./art/catalog-pasta.webp": "736653378821de6202b82fc5ac35afd0fb90606b0e95268a84169c615652f9d7",
  "./art/catalog-desserts.webp": "a5f614a84eae26560ebf2c3e610d590c8fd4c83a14faaafdf4ba5f363773bbe7",
  "./art/catalog-air_fryer.webp": "9a6c63c29f18982f54d3c7f4ac28e413187730787f2eccaf2d5147e3c1d5b848",
  "./art/catalog-bread_maker.webp": "b73c6a7eaee3abac04739b7f3ebe79021f52cdd5f4a99dc7456f4028cdf57db3",
  "./art/catalog-steamer.webp": "874f75d5e2ba27fcfc16a8fb55f4b1176d6773f3e2be2f0eca349e8a77036ed1",
  "./art/catalog-mixer.webp": "21881ef2fbb99f3dc0696449c27b561280bf4bf640055a385d52d6f7b867a022",
  "./art/catalog-oven.webp": "9778af577e1c7b35c15c57d18a61f61540c806494c80f7168816b6d0ae75f9df",
  "./art/catalog-frying_pan.webp": "c393b23283d0ad8a2b88f86e6d9ffc11c00a3dca38185c3b3eca52cab7f9161a",
  "./art/card-frames.css": "32d4fd1bf71ebe61b19fad75d37c3f947675a093c0a5d577fd9d3c7eb2839acc",
  "./art/card-frame-v1.png": "0757e1fffe2fcac330df8a646fc228bcf7a084c53fcce17dec8f9f5b225ecd27",
  "./art/card-frame-v11.png": "98ecaacd4ef5866dfd426da0b9c24431ff45f7aac88ab3205b9d9eb2dc245db5",
  "./art/card-frame-featured.png": "c1f78ff834d0a070926059d7e63cb9dad7dc9e1e7394b991c72d8762bfa49f03",
  "./art/cook-quiet-gnome.png": "33173445ab57679a56a23e0216ec9063c434ba5d189740cb701fa76bfca02080",
  "./art/home-timer-small.png": "f263be80fed5182ee59c7d27b18423eee7a26d5771829a37be1849f276f35fdc",
  "./art/home-timer-olive-left.png": "3cd81ba8eef214d7e7ed10ed44c1f21dfd5c7d166f9b13c4b4d8f2e68e511bdf",
  "./art/home-timer-olive-right.png": "bd4ee54a7cf445b6ca23ef190321bb1db655eddd0b072e200ec9f1f5c7e29e43",
  "./art/home-family-olive.png": "5fc6a35eb419af76c54901c9f8fd474e0f4166c2068f632279d7c99dff989aee",
  "./art/home-soups.png": "c44e422d1aa6b0d320ac0c5915508897253de2f7a8d2e667c7661f8a76b9fb4c",
  "./art/home-main-dishes.png": "270e750b1b84008baf6e73d064b090576927d0afe79c3bc187dccf760de57b55",
  "./art/home-salads.png": "17836c522eb0ff67bd0caf33f784fbd65fea5447bfca69c6a17152db91d56076",
  "./art/home-baking.png": "13eed5795d92a6962a4986aa71cc126e269c39876b9605767f6de704c24ea642",
  "./art/home-desserts.png": "ff8f71f755ade08a5249c00c729a8895d2f9060083d5e4ece888fa87c4c3fe95",
  "./art/home-cookbook.png": "3ee4a774317e0d0249cd5558cce11fa9bcf4d53b165d63cbd4370f2775d70378",
  "./art/home-timer.png": "9c4b50eac320287706d9582ad6068dad97af15e0542a5f5c3528a10c84d11f9f",
  "./art/home-pantry.png": "75e8d76a972b8f3401b0eaf167d36bb963edc7d705440b4e65995e79e39c20b6",
  "./art/home-calculator.png": "29120aeaa493773adacad9543acee9697f79a5abc6ef1447b9bac89c5024255c",
  "./art/home-next.png": "8b1f23291183f92cd92459f487a467c112e2c3eef9ebd3002003a1bf04a3210a",
  "./art/home-featured-olive.png": "4f411564e419f50633dca362b4c18f03df27f0b2622db5a1174818ae8ae4516d",
  "./art/home-timer-main.png": "1e9a6dc4d8f22bce31e2715a7a344079056dcec1e2e190901ec254d68b5757b8",
  "./art/home-family.png": "f8665e801d9f6f0059807a15bec14f562352c9bab5714687e11ba0d55a8cd5b2",
  "./art/home-footer.png": "206f0457083cbb68cc4345d91d62db10dcd5e815f1690a95b9f07c3379bb1db5",
  "./art/header-home.webp": "0f12b22093ae906e4b61010f99aed833eb95ebeadeda9bbe683369150604f795",
  "./art/header-profile.webp": "7a76d698d7accc084094e2b0b8f402f51ec86ecad85f5c76c57c267de212843a",
  "./art/paper-mirror.png": "95397655df4c8b5329c0af4ad1fe75e05b57f525fedce19f445004d7c6ef20eb",
  "./art/olive-left.png": "9abe6f25faa4d147dad7aa0beb40ed9516eee12e186fed9991a45065d8b21613",
  "./art/olive-right.png": "287b05d77352f51b1708db1bcf07234f9396f01b0511d36ed890f087d4aff991",
  "./art/nav-home.png": "cb4afe95bd2757d423fe1c2916a2d96dfb9710524a7fc00e7f3f74a6bdea1c8d",
  "./art/nav-recipes.png": "2e5578371b44cf63527351b03b481dcd819d22e258ff174c7bd1b6430a19ed1e",
  "./art/nav-cook.png": "dda77be8f688e935c6edadf2c0788b2ef9fa5de4b0312381666541f5143cd7de",
  "./art/nav-plan.png": "60249da082a9368c77af286b166e02adfc5bf7f1bde7636ccec2641aea068a35",
  "./art/nav-profile.png": "432f03cbaa7746c9b34045d724af9f0bf4448c63367631595680a1b6e6ad2199",
  "./art/nav-shopping.png": "fd34e62a6f73057f8353451ac9e76aef6e42f0db55ed6cc5e0b89d46a721b446",
  "./art/bell.png": "fee8b1c423f829aa819f8d9a6ec4bd93ca06fed4121c59c17239c2b9e82d159d",
  "./art/settings.png": "c819f38bfb9e2164e59ba41e3fe20d29fdb3f79139273d4f0577f305775296c0",
  "./art/footer-divider.png": "206f0457083cbb68cc4345d91d62db10dcd5e815f1690a95b9f07c3379bb1db5",
  "./art/chef_hat.png": "871addf13f4373d2df0d61c4b28f0603f5fad1b8f5e58751a87b2ea4cbe0e283",
  "./art/MarckScript-Regular.ttf": "504de8cc6f919163bc9afb67b9bc208d258230c5e8d00cb82ec52474f9fafc3b",
  "./": "14db6bc02ddc48e3d8dc6664e5187671f3b68a8ad39fad4e90861f2d60ef9b9a",
  "./index.html": "14db6bc02ddc48e3d8dc6664e5187671f3b68a8ad39fad4e90861f2d60ef9b9a",
  "./chef.css": "cc27f8f472767218a497646e777c14fd125883ac8101fc74fd4a49dd5219dcdf",
  "./family-v2.css": "815d2016d430077ce12063b75d98349f6efc298a81437f6528c037d018e9bb9a",
  "./chef.js": "4f23925660096ff8e23e98c83ee45847951e5ed285183dc038a6daba6aa5d84c",
  "./manifest.webmanifest": "dd3f9a7cbfdebc86247aab6fabb960db86b0410fd64b3513f129312def09ca36"
};
/* END CORE DIGESTS */
const urlFor=x=>new URL(x,ROOT).href;
const shell=new Set(CORE.map(urlFor));
const rootOK=ROOT.pathname==='/GNOME-Recipes/chef/';
self.addEventListener('install',e=>e.waitUntil((async()=>{
  if(!rootOK)throw Error('Unexpected PWA scope');
  try{
    // Do not install a mixed release if the host is updated in place or serves stale bytes.
    // Wait for every in-flight operation in the batch before removing a failed generation.
    const c=await caches.open(CACHE);
    for(let i=0;i<CORE.length;i+=8){
      const batch=await Promise.allSettled(CORE.slice(i,i+8).map(async x=>{
        const url=urlFor(x),res=await fetch(url,{cache:'reload',credentials:'omit',redirect:'error'});
        if(!res.ok||res.type!=='basic'||res.redirected||/\b(private|no-store)\b/i.test(res.headers.get('Cache-Control')||''))throw Error('Invalid shell response: '+x);
        const hash=await crypto.subtle.digest('SHA-256',await res.clone().arrayBuffer());
        const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
        if(hex!==CORE_SHA256[x])throw Error('Shell bytes do not match this release: '+x);
        await c.put(url,res);
      }));
      const failure=batch.find(r=>r.status==='rejected');
      if(failure)throw failure.reason;
    }
  }
  catch(e){await caches.delete(CACHE);throw e}
  // No skipWaiting: active clients keep the old complete shell until they close.
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  if(!rootOK)return;
  // Preserve already downloaded public photos across shell upgrades. Never migrate account URLs.
  for(const name of OLD){
    if(name.includes('-public-')){
      try{
        const names=await caches.keys();if(!names.includes(name))continue;
        const old=await caches.open(name),dest=await caches.open(PUBLIC);
        for(const request of await old.keys()){
          const u=new URL(request.url);
          if(request.method!=='GET'||request.headers.has('Authorization')||request.headers.has('apikey')||u.search||u.hash||
            !(u.origin===ROOT.origin&&publicAsset(u)||remoteBookAsset(u))||await dest.match(request))continue;
          const response=await old.match(request),cc=response?.headers.get('Cache-Control')||'';
          if(response?.ok&&['basic','cors'].includes(response.type)&&!/\b(private|no-store)\b/i.test(cc))await dest.put(request,response);
        }
      }catch{continue} // Keep the old public cache if storage is full or migration fails.
    }
    await caches.delete(name);
  }
  // No clients.claim: do not switch a running page to another version.
})()));
self.addEventListener('message',e=>{
  if(e.data?.type==='CHEF_SHELL_VERSION'&&e.ports?.[0])e.ports[0].postMessage({chefShell:1});
});
// Explicit public-book downloads. Never accept arbitrary URLs, credentials or account images.
function validDownload(a){
 return a&&typeof a.path==='string'&&/^recipes\/(photos|ingredients|images|product-icons)\/[A-Za-z0-9_./-]+\.(webp|png|jpe?g)$/i.test(a.path)&&
  a.path.split('/').every(x=>x&&x!=='.'&&x!=='..')&&/^[a-f0-9]{40}$/.test(a.sha)&&
  Number.isSafeInteger(a.size)&&a.size>0&&a.size<=32*1024*1024;
}
async function matchesBlob(res,a){
 if(!res||!res.ok)return false;
 const bytes=await res.clone().arrayBuffer();if(bytes.byteLength!==a.size)return false;
 const prefix=new TextEncoder().encode('blob '+bytes.byteLength+'\0'),all=new Uint8Array(prefix.length+bytes.byteLength);
 all.set(prefix);all.set(new Uint8Array(bytes),prefix.length);
 const hash=await crypto.subtle.digest('SHA-1',all);
 return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('')===a.sha;
}
self.addEventListener('message',e=>{
 if(e.data?.type!=='CHEF_PREPARE_PUBLIC_BOOK'||!e.ports?.[0])return;
 const port=e.ports[0],{assets,remote}=e.data;
 e.waitUntil((async()=>{
  if(!rootOK||typeof remote!=='boolean'||!Array.isArray(assets)||assets.length>5000||!assets.every(validDownload)||
    new Set(assets.map(a=>a.path)).size!==assets.length||assets.reduce((n,a)=>n+a.size,0)>512*1024*1024){
    port.postMessage({error:true});return;
  }
  const cache=await caches.open(PUBLIC);let index=0,done=0,failed=0;
  const base=remote?'https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/main/':new URL('../',ROOT).href;
  async function run(){
   while(index<assets.length){
    const a=assets[index++],url=new URL(a.path,base).href;
    try{
     const old=await cache.match(url);
     if(!await matchesBlob(old,a)){
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
      try{
       const res=await fetch(url,{credentials:'omit',mode:remote?'cors':'same-origin',redirect:'error',cache:'no-cache',signal:controller.signal});
       if(!res.ok||!['basic','cors'].includes(res.type)||/\b(private|no-store)\b/i.test(res.headers.get('Cache-Control')||'')||!await matchesBlob(res,a))throw Error('Invalid public image');
       await cache.put(url,res);
      }finally{clearTimeout(timer)}
     }
    }catch{failed++}
    done++;port.postMessage({done,failed,total:assets.length});
   }
  }
  await Promise.all([run(),run()]);port.postMessage({finished:true,done,failed,total:assets.length});
 })().catch(()=>{try{port.postMessage({error:true})}catch{}}));
});
self.addEventListener('notificationclick',e=>{
  if(!e.notification.tag?.startsWith('chef-timer-'))return;
  e.notification.close();
  const id=e.notification.data?.recipeId,route=typeof id==='string'&&/^[1-9]\d*$/.test(id)?'#/recipe/'+id:'#/timers';
  const target=new URL(ROOT.href);target.hash=route;
  e.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=clients.find(c=>{try{const u=new URL(c.url);return u.origin===target.origin&&u.pathname===ROOT.pathname}catch{return false}});
    if(client){await client.navigate(target.href);await client.focus()}else await self.clients.openWindow(target.href)
  })())
});
function safeImagePath(path){try{const p=path.split('/').map(decodeURIComponent);return p.length>=2&&['photos','ingredients','images','product-icons'].includes(p[0])&&p.every(x=>x&&x!=='.'&&x!=='..'&&!/[\\/?#\u0000-\u001f]/.test(x))&&/\.(webp|png|jpe?g)$/i.test(p.at(-1))}catch{return false}}
function publicAsset(u){
  const prefix=new URL('../recipes/',ROOT).pathname;
  return u.pathname.startsWith(prefix)&&safeImagePath(u.pathname.slice(prefix.length));
}
function remoteBookAsset(u){
 if(u.origin!=='https://raw.githubusercontent.com'||u.search||u.hash)return false;
 const prefix='/MarilenkusHA/GNOME-Recipes/main/recipes/';
 return u.pathname.startsWith(prefix)&&safeImagePath(u.pathname.slice(prefix.length));
}
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(!rootOK||r.method!=='GET'||r.headers.has('Authorization')||r.headers.has('apikey')||u.search)return;
  if(r.destination==='image'&&remoteBookAsset(u)){
    e.respondWith((async()=>{
      const c=await caches.open(PUBLIC);
      if(self.navigator?.onLine===false){const saved=await c.match(r);if(saved)return saved}
      try{const res=await fetch(r,{credentials:'omit',mode:'cors',redirect:'error',cache:'no-cache'});
        if(!res.ok||res.type!=='cors')throw Error('Image unavailable');
        await c.put(r,res.clone());return res;
      }catch{const saved=await c.match(r);return saved||Response.error()}
    })());return;
  }
  if(u.origin!==ROOT.origin)return;
  // Some browser engines preserve a navigation fragment in Request.url.
  // Route fragments never select a cache key; signed/query URLs still bypass us.
  u.hash='';
  const navigation=r.mode==='navigate'&&(u.href===ROOT.href||u.href===urlFor('./index.html'));
  const core=shell.has(u.href);
  // Root cookbook, editor, auth and arbitrary URLs are never intercepted.
  if(navigation||core){
    e.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(u.href)||Response.error()})());
    return;
  }
  if(r.destination!=='image'||!publicAsset(u))return;
  e.respondWith((async()=>{
    const c=await caches.open(PUBLIC),old=await c.match(r);
    // Revalidate public images so replacing a published image reaches existing installations.
    if(old&&self.navigator?.onLine===false)return old;
    try{
      const res=await fetch(r,{credentials:'omit',redirect:'error',cache:'no-cache'});
      const cc=res.headers.get('Cache-Control')||'';
      if(res.ok&&res.type==='basic'&&!res.redirected&&!/\b(private|no-store)\b/i.test(cc))try{await c.put(r,res.clone())}catch{}
      return res.ok?res:old||res;
    }catch{return old||Response.error()}
  })());
});
