# 🔋 Decentralized Energy Trading Platform

Welcome to a revolutionary way to trade renewable energy peer-to-peer on the blockchain! This project enables households and businesses with solar panels or other renewable sources to sell excess energy directly to buyers, solving real-world problems like energy waste, high utility bills, and lack of transparency in energy markets. Using the Stacks blockchain and Clarity smart contracts, it ensures secure, transparent transactions with dynamic pricing based on real-time supply verification.

## ✨ Features
🔋 Peer-to-peer energy trading for renewables  
📈 Dynamic pricing that adjusts rates based on real-time supply and demand  
✅ Real-time supply verification via oracles  
💰 Automated billing and settlements using STX or custom tokens  
🛡️ Immutable tracking of energy production and consumption  
⚖️ Dispute resolution for fair trades  
📊 Analytics for users to monitor their energy footprint  
🚫 Prevention of double-spending or fraudulent claims  

## 🛠 How It Works
**For Energy Producers (Sellers)**  
- Register your production setup via the UserRegistry contract.  
- Verify your energy output using the SupplyVerification contract (integrates with external oracles for real-time data).  
- List excess energy in the EnergyPool contract.  
- The DynamicPricing contract automatically adjusts your selling price based on current supply levels and market demand.  
- Once matched with a buyer via the MatchingEngine contract, the BillingSettlement contract handles payment securely.  

**For Energy Consumers (Buyers)**  
- Register and browse available energy listings through the UserRegistry and EnergyPool contracts.  
- Place bids or buy at dynamic rates calculated by the DynamicPricing contract.  
- Complete transactions with automated billing via the BillingSettlement contract.  
- Use the DisputeResolution contract if there's any issue with delivery or quality.  

**Overall System**  
The platform uses 8 smart contracts written in Clarity to orchestrate the process:  
1. **UserRegistry.clar**: Handles user registration, profiles, and KYC-like verification.  
2. **SupplyVerification.clar**: Integrates with oracles to confirm real-time energy supply from producers.  
3. **EnergyPool.clar**: Manages the pool of available energy listings from sellers.  
4. **DemandRegistry.clar**: Tracks buyer demands and preferences for energy matching.  
5. **DynamicPricing.clar**: Calculates and adjusts prices dynamically based on supply verification data (e.g., lower prices during high supply).  
6. **MatchingEngine.clar**: Automates matching between sellers and buyers based on price, location, and availability.  
7. **BillingSettlement.clar**: Processes payments, invoices, and settlements with support for STX tokens or custom utility tokens.  
8. **DisputeResolution.clar**: Allows arbitration for disputes, with voting or escrow mechanisms for fairness.  

This setup ensures efficient, waste-reducing energy distribution while providing economic incentives through smart contract billing for dynamic pricing. Get started by deploying these contracts on the Stacks testnet!