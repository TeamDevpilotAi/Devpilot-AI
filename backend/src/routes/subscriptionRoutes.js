const express = require("express");
const { cancelSubscription, getSubscriptionSummary, selectPlan } = require("../controllers/subscriptionController");

const router = express.Router();
router.post("/cancel", cancelSubscription);
router.get("/me", getSubscriptionSummary);
router.post("/select-plan", selectPlan);

module.exports = router;
