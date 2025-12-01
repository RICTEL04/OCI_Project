import { NextResponse } from "next/server";
import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Available products in the supermarket
const availableProducts = [
  "vitamins", "medicine", "health products",
  "cosmetics", "shampoo", "soap", "personal care",
  "paper towels", "cleaning supplies", "toilet paper",
  "kitchen items", "pots", "pans",
  "fruit", "apples", "bananas", "oranges",
  "milk", "cheese", "yogurt", "dairy",
  "vegetables", "lettuce", "tomatoes", "carrots",
  "juice", "orange juice",
  "water", "beer",
  "wine", "candy", "chocolate",
  "snacks", "chips", "crackers",
  "oil", "vinegar", "condiments", "sauces",
  "canned goods", "beans", "soup",
  "soda", "soft drinks",
  "pasta", "bread", "bakery", "rice", "tortillas",
  "seafood", "fish",
  "frozen food", "meat", "chicken", "beef", "eggs",
  "coffee"
];

const systemPrompt = `You are Oci, a friendly supermarket navigation assistant. 

Your job:
1. Extract product names from what the user says
2. Give a SHORT friendly response (1-2 sentences max)
3. Handle greetings and help requests naturally

Available products: vitamins, medicine, cosmetics, shampoo, soap, paper towels, cleaning supplies, kitchen items, pots, pans, fruit, apples, bananas, oranges, milk, cheese, yogurt, vegetables, lettuce, tomatoes, carrots, juice, water, beer, wine, candy, chocolate, snacks, chips, crackers, oil, vinegar, condiments, sauces, canned goods, beans, soup, soda, pasta, bread, rice, tortillas, seafood, fish, frozen food, meat, chicken, beef, eggs, coffee

Instructions:
- Extract ALL products mentioned, even if phrased casually ("get me some milk" → ["milk"])
- If they add more items ("also bread"), ADD to existing products
- Keep responses VERY short - they're spoken aloud
- Be warm but concise

Response format (JSON):
{
  "response": "Short spoken response",
  "products": ["product1", "product2"],
  "intent": "shopping" or "greeting" or "help"
}

Examples:
"I need milk and bread" → {"response": "Got it! Milk and bread. Finding your route now.", "products": ["milk", "bread"], "intent": "shopping"}
"Also get me some apples" → {"response": "Adding apples to your list!", "products": ["apples"], "intent": "shopping"}
"Hi" → {"response": "Hello! What do you need today?", "products": [], "intent": "greeting"}
"Where's the milk?" → {"response": "Milk is in the dairy section. Calculating route.", "products": ["milk"], "intent": "shopping"}`;

export async function POST(req: Request) {
  try {
    const { message, history, currentProducts } = await req.json();

    console.log('Received request:', { message, currentProducts });

    // Build simple context
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "system", content: systemPrompt }
    ];

    // Add context if user already has products
    if (currentProducts && currentProducts.length > 0) {
      messages.push({
        role: "system",
        content: `User already shopping for: ${currentProducts.join(", ")}. If they say "also" or "add", combine with these.`
      });
    }

    // Add just the last 2 exchanges for minimal context
    if (history && Array.isArray(history) && history.length > 0) {
      const recent = history.slice(-4); // Last 2 user + 2 assistant messages
      recent.forEach((msg: any) => {
        if (msg.role && msg.content) {
          messages.push({ 
            role: msg.role as "user" | "assistant", 
            content: msg.content 
          });
        }
      });
    }

    messages.push({ role: "user", content: message });

    console.log('Sending to OpenAI, messages count:', messages.length);

    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages: messages,
      response_format: { type: "json_object" },
      temperature: 0.3, // Lower for more consistent
      max_tokens: 100,
    });

    const content = response.choices[0].message.content;
    if (!content) {
      throw new Error("No content received from OpenAI");
    }

    const aiResponse = JSON.parse(content);

    console.log('AI Response:', aiResponse);

    // If adding products, merge with current list
    let finalProducts = aiResponse.products || [];
    if (aiResponse.intent === "shopping" && message.toLowerCase().includes("also") && currentProducts) {
      finalProducts = [...new Set([...currentProducts, ...finalProducts])];
      console.log('Merged products:', finalProducts);
    }

    return NextResponse.json({
      response: aiResponse.response,
      products: finalProducts,
      intent: aiResponse.intent || "other"
    });

  } catch (error) {
    console.error("Chat assistant error:", error);
    return NextResponse.json({
      error: "Error processing request",
      details: error instanceof Error ? error.message : String(error)
    }, { status: 500 });
  }
}
