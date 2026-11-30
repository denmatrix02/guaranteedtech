import { NextResponse } from "next/server";
import * as XLSX from "xlsx";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";

    const sampleRows = [
      {
        SKU: "HP-840-G8-I7-16-512",
        "Product Name": "HP EliteBook 840 G8 Intel Core i7 16GB 512GB SSD",
        Category: "Laptops",
        Brand: "HP",
        "Base Price (NGN)": 620000,
        "Stock Quantity": 8,
        Condition: "REFURBISHED",
        "Azikiwe Showroom Stock": 5,
        "Asa Road Showroom Stock": 3,
        "Short Description": "14-inch FHD IPS, Intel Core i7 11th Gen, 16GB RAM, 512GB PCIe NVMe SSD, Backlit Keyboard.",
      },
      {
        SKU: "TP-T14-G2-I5-16-256",
        "Product Name": "Lenovo ThinkPad T14 Gen 2 Intel Core i5 16GB 256GB SSD",
        Category: "Laptops",
        Brand: "Lenovo",
        "Base Price (NGN)": 485000,
        "Stock Quantity": 6,
        Condition: "REFURBISHED",
        "Azikiwe Showroom Stock": 4,
        "Asa Road Showroom Stock": 2,
        "Short Description": "Mil-spec rugged business laptop, 14-inch anti-glare display, dual batteries, fingerprint reader.",
      },
      {
        SKU: "DELL-OPT-7080-TOWER",
        "Product Name": "Dell OptiPlex 7080 Tower Intel Core i7 32GB 1TB NVMe",
        Category: "Desktops",
        Brand: "Dell",
        "Base Price (NGN)": 450000,
        "Stock Quantity": 4,
        Condition: "OPEN_BOX",
        "Azikiwe Showroom Stock": 2,
        "Asa Road Showroom Stock": 2,
        "Short Description": "Heavy-duty engineering & programming desktop workstation with 500W power supply.",
      },
      {
        SKU: "HP-LJ-M404DN",
        "Product Name": "HP LaserJet Pro M404dn Duplex Network Monochrome Printer",
        Category: "Printers",
        Brand: "HP",
        "Base Price (NGN)": 395000,
        "Stock Quantity": 5,
        Condition: "BRAND_NEW",
        "Azikiwe Showroom Stock": 3,
        "Asa Road Showroom Stock": 2,
        "Short Description": "Fast two-sided laser printing up to 40 ppm, Ethernet network ready, HP Auto-On/Auto-Off.",
      },
      {
        SKU: "APC-SMT-1500VA",
        "Product Name": "APC Smart-UPS 1500VA LCD 230V Pure Sine Wave",
        Category: "Other Accessories",
        Brand: "APC",
        "Base Price (NGN)": 650000,
        "Stock Quantity": 3,
        Condition: "BRAND_NEW",
        "Azikiwe Showroom Stock": 2,
        "Asa Road Showroom Stock": 1,
        "Short Description": "Clean pure sine wave battery backup for business workstations and server equipment.",
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Inventory");

    if (format === "csv") {
      const csvBuffer = XLSX.write(workbook, { bookType: "csv", type: "buffer" });
      return new NextResponse(csvBuffer, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="GuaranteedTech_Inventory_Template.csv"',
        },
      });
    }

    const xlsxBuffer = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });
    return new NextResponse(xlsxBuffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="GuaranteedTech_Inventory_Template.xlsx"',
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
