// @ts-check
import { join } from "path";
import { readFileSync } from "fs";
import express from "express";
import serveStatic from "serve-static";
import shopify from "./shopify.js";
import GDPRWebhookHandlers from "./gdpr.js";
import dbMongo from "./backend/connection/conn.js";
import {merchantInfo, credentials } from "./backend/Schema/schema.js";
import { DataType} from "@shopify/shopify-api";
import adminRoutes from "./backend/Routes/admin/adminRoutes.js";
import cors from 'cors';
import { verifyWebhooks } from "./backend/controllers/webhooks/verifyWebhooks.js";
import { privayPolicy } from "./backend/controllers/admin/privacyPolicy.js";
import storeRoutes from "./backend/Routes/storefront/storeRoutes.js";
import dotenv from 'dotenv'
const __dirname = path.resolve();
import path from 'path';

dbMongo();
dotenv.config()
const PORT = parseInt(
  process.env.BACKEND_PORT || process.env.PORT || "8090",
  10
);


// console.log("PORT ==>",process.env.PORT)
// console.log("NAME ==>",process.env.name)

const STATIC_PATH =
  process.env.NODE_ENV === "production"
    ? `${process.cwd()}/web/frontend/dist`
    : `${process.cwd()}/frontend/`;

    
const app = express();

app.post(shopify.config.webhooks.path, express.text({type: '*/*'}), verifyWebhooks);
app.use(express.json());

app.use(cors({ origin: "*" }));
app.get("/api/privacy-policy", privayPolicy);
app.use("/api/", storeRoutes);
app.get("/api/js", (req, res) => {
  console.log("enterrrrrrrrrrrrrrrrrrr");
  console.log(__dirname)
  const customerPortalScriptPath = path.join(__dirname, 'virender.js');
  res.sendFile(customerPortalScriptPath)
})
app.get("/api/css", (req, res) => {
  console.log("enterrrrrrrrrrrrrrrrrrrincsss");
  console.log(__dirname)
  const customerPortalScriptPath = path.join(__dirname, 'virender.css');
  console.log("__dirname",customerPortalScriptPath)

  res.sendFile(customerPortalScriptPath)
})

// Set up Shopify authentication and webhook handling
app.get(shopify.config.auth.path, shopify.auth.begin());
app.get(
  shopify.config.auth.callbackPath,
  shopify.auth.callback(),
  async (req, res, next) => {
    const { shop, accessToken } = res.locals.shopify.session;
    const session = res.locals.shopify.session;
    const mainSettings = {
      settings: {
        general: {
          label_price_seperator: "",
          label_addonprice_format: "(+ {{addon}})",
          hide_pay_button: true,
          widget_position: "before_atc",
          help_text_settings: "help_text",
          enabled: true,
        },
        translations: {
          selection_addon: "Selection will add {{addon}} to the price",
          custom_product_name: "Selections",
        },
        error_mssg: {
          required: "This field is required",
        },
        allowed_extensions: ["pdf", "jpeg", "png", "jpg"],
      },
    };

    const existingShop = await credentials.findOne({ shop });

    if (!existingShop) {
      const client = new shopify.api.clients.Rest({session});
    const theme = await client.get({ path: "themes", type: DataType.JSON });
    const themeId = theme.body.themes.find((el) => el.role === "main");

    console.log("theme id", themeId)
    const getAssetsData = await client.get({ path: `themes/${themeId.id}/assets`, type: DataType.JSON });
     const findJsonTemplate = getAssetsData.body.assets.find((asset) => { 
         return asset.key === "templates/product.json"; 
     }); 
   let themeType = findJsonTemplate == undefined ? "vintage" : "modern";


   console.log(themeType, "type of theme")

      const shopData = new credentials({
        shop,
        accessToken,
        active_status: 1,
        payment_status: 0,
        main_settings: mainSettings,
        theme_type: "modern",
      });

      await shopData.save();
      console.log("Shop Info successfully saved");
    }
    const merchantData = await shopify.api.rest.Shop.all({ session });
    console.log(merchantData.data[0], "data merchant")
    const saveData = await merchantInfo.findOneAndUpdate({ shop }, {
      shop,
      email : merchantData.data[0].email,
      country_name: merchantData.data[0].country_name,
      shop_owner : merchantData.data[0].shop_owner,
      iana_timezone : merchantData.data[0].iana_timezone
    }, {
      upsert: true, 
      new : true
    })
     
    console.log("Merchant info Succesfully Saved!", saveData)
    next();
  },
  shopify.redirectToShopifyOrAppRoot()
);


app.post(
  shopify.config.webhooks.path,
  shopify.processWebhooks({ webhookHandlers: GDPRWebhookHandlers })
);

app.use("/api/", shopify.validateAuthenticatedSession(), adminRoutes);

app.use(shopify.cspHeaders());
app.use(serveStatic(STATIC_PATH, { index: false }));

app.use("/*", shopify.ensureInstalledOnShop(), async (_req, res, _next) => {
  return res
    .status(200)
    .set("Content-Type", "text/html")
    .send(readFileSync(join(STATIC_PATH, "index.html")));
});

app.listen(PORT);
