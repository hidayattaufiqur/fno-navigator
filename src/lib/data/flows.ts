export type Stage = {
  id: string
  title: string
  description: string
  roles: string[]
  menuPaths: string[]
  docs: { title: string; url: string }[]
  pitfalls: string[]
  prerequisites: string[]
  tables: string[]
  /** Conditional-FK / polymorphic badge, e.g. "conditional FK — requires AccountCode" */
  relations?: { from: string; to: string; note?: string; fields?: string[]; badge?: string }[]
  approvals?: string[]
  /** What this stage posts, and what it deliberately does not. Presence means "authored";
   *  absence means "not yet reviewed" — the two are different and the UI must not conflate
   *  them. An authored stage with an empty `creates` genuinely posts nothing. */
  impact?: {
    /** Journals / transactions / documents this action writes. Must exist in `stage.tables`. */
    creates?: string[]
    /** Tables a reader would reasonably expect this action to write, and which it does not.
     *  Need not be in `stage.tables` — that absence is the point. */
    doesNot?: string[]
  }
  /** Off the happy path: a branch, not a mandatory sequential step */
  optional?: boolean
}

export type Flow = {
  id: string
  title: string
  summary: string
  module: string
  stages: Stage[]
  edges: { from: string; to: string }[]
}

export type FieldType =
  | 'String'
  | 'Int'
  | 'Int64'
  | 'Real'
  | 'Enum'
  | 'Date'
  | 'Time'
  | 'UtcDateTime'
  | 'Guid'
  | 'Container'

export type TableField = {
  name: string
  /** X++ base type of the field, as the standard model declares it */
  type: FieldType
  /** Target table name if this is a FK/RecId reference */
  fkTarget?: string
  /** Plain-English description of what this field means in business context */
  note: string
}

export type TableDef = {
  name: string
  /** One-liner describing what this table stores in business terms */
  description: string
  /** D365FO module this table primarily belongs to */
  module: string
  fields: TableField[]
  docsUrl?: string
}

export const roles = [
  'All',
  'Sales',
  'CSR',
  'Warehouse',
  'AR',
  'AP',
  'Buyer',
  'Controller',
  'Planner',
  'Production',
  'Project',
  'Service',
  'HR',
  'IT'
]

export const modules = [
  'All',
  'Sales',
  'Procurement',
  'Production',
  'Inventory',
  'Project',
  'Finance',
  'HR',
  'Service'
]

export const flows: Flow[] = [
  {
    id: 'otc',
    title: 'Order to Cash',
    summary: 'Quote to invoice to cash collection for customer sales.',
    module: 'Sales',
    stages: [
      {
        id: 'quote',
        title: 'Create Quote',
        description: 'Capture a customer offer with pricing, validity dates, and item lines before converting to a sales order.',
        roles: ['Sales'],
        menuPaths: ['Sales and marketing > Sales quotations > All quotations'],
        docs: [
          {
            title: 'Sales quotations overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/sales-marketing/tasks/create-edit-sales-quotations'
          },
          {
            title: 'Create a new trade agreement',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/sales-marketing/tasks/create-new-trade-agreement'
          }
        ],
        pitfalls: [
          'A zero credit limit blocks only when CustTable.MandatoryCreditLimit = Yes — an unset limit is not a zero-limit block',
          'Price/discount agreement not active for the quote date — wrong price pulled',
          'Expiry date not set — quote stays open indefinitely',
          'A quotation line for a stocked item writes an InventTrans row with status Quotation issue. It reserves nothing'],
        prerequisites: ['Customer account (CustTable)', 'Price/discount agreement (optional)'],
        tables: ['SalesQuotationTable', 'SalesQuotationLine', 'CustTable', 'PriceDiscTable', 'PriceDiscAdmTrans', 'InventTrans'],
        impact: {
          creates: ['SalesQuotationTable', 'SalesQuotationLine', 'InventTrans'],
          doesNot: ['SalesTable', 'CustTrans'],
        },
        relations: [
          {
            from: 'SalesQuotationTable',
            to: 'CustTable',
            fields: ['SalesQuotationTable.CustAccount → CustTable.AccountNum'],
            note: 'Quote header references the customer being quoted',
          },
          {
            from: 'SalesQuotationLine',
            to: 'SalesQuotationTable',
            fields: ['SalesQuotationLine.QuotationId → SalesQuotationTable.QuotationId'],
            note: 'Each quote line belongs to its parent quote header',
          },
          {
            from: 'SalesQuotationLine',
            to: 'InventTable',
            fields: ['SalesQuotationLine.ItemId → InventTable.ItemId'],
            note: 'Quote lines reference released products in the item master',
          },
          {
            from: 'PriceDiscAdmTrans',
            to: 'PriceDiscTable',
            fields: ['PriceDiscAdmTrans.PriceDiscTableRef → PriceDiscTable.RecId'],
            note: 'Active trade agreements are in PriceDiscTable. PriceDiscAdmTrans is the journal line they were posted from, and it points to the active row',
          },
        ],
        approvals: ['Quote approval workflow'],
      },
      {
        id: 'so',
        title: 'Create Sales Order',
        description: 'Convert a quote (or create directly) into a sales order, setting delivery dates, dimensions, and inventory reservations. Confirmation is a separate posting event.',
        roles: ['Sales'],
        menuPaths: ['Sales and marketing > Sales orders > All sales orders'],
        docs: [
          {
            title: 'Create sales orders',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/sales-marketing/tasks/create-sales-orders',
          },
          {
            title: 'Sales orders overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/sales-marketing/overview-sales-marketing',
          },
        ],
        pitfalls: [
          'Delivery terms or mode of delivery not set on the order',
          'InventDim mismatch: site/warehouse required fields not defaulted',
          'SalesTable.InvoiceAccount ≠ CustAccount — the invoice goes to a different customer than the order',
          'A line for a stocked item writes InventTrans with status On order as soon as it is saved, before any reservation',
        ],
        prerequisites: ['Released product (InventTable)', 'Site and warehouse configured'],
        tables: ['SalesTable', 'SalesLine', 'CustTable', 'InventDim', 'InventTable', 'AgreementHeader', 'AgreementLine', 'SalesAgreementHeader', 'InventTrans'],
        impact: {
          creates: ['SalesTable', 'SalesLine', 'InventTrans'],
          doesNot: ['CustConfirmJour', 'CustTrans', 'VendTrans'],
        },
        relations: [
          {
            from: 'SalesTable',
            to: 'CustTable',
            fields: ['SalesTable.CustAccount → CustTable.AccountNum'],
            note: 'Order header links to the ordering customer; SalesTable.InvoiceAccount may point to a different billing customer',
          },
          {
            from: 'SalesLine',
            to: 'SalesTable',
            fields: ['SalesLine.SalesId → SalesTable.SalesId'],
            note: 'Each sales line belongs to its parent order header',
          },
          {
            from: 'SalesLine',
            to: 'InventTable',
            fields: ['SalesLine.ItemId → InventTable.ItemId'],
            note: 'Lines reference released products in the item master',
          },
          {
            from: 'SalesLine',
            to: 'InventDim',
            fields: ['SalesLine.InventDimId → InventDim.inventDimId'],
            note: 'InventDimId is a system-generated hash that encodes the combination of site, warehouse, batch, serial, and tracking dimensions for the line',
          },
          {
            from: 'SalesTable',
            to: 'AgreementHeader',
            fields: ['SalesTable.MatchingAgreement → AgreementHeader.RecId'],
            badge: 'conditional FK — requires AgreementClassification = the sales classification',
            note: 'A sales order can be released against an agreement; MatchingAgreement references the generic AgreementHeader, whose AgreementClassification discriminates the agreement type (SalesAgreementHeader is the sales subtype that carries CustAccount and SalesNumberSequence)',
          },
          {
            from: 'AgreementLine',
            to: 'AgreementHeader',
            fields: ['AgreementLine.Agreement → AgreementHeader.RecId'],
            note: 'Each AgreementLine specifies a quantity or value commitment for one item under the parent AgreementHeader',
          },
        ],
        approvals: ['Configured customer credit check'],
      },
      {
        id: 'confirm',
        title: 'Confirm Sales Order',
        description: 'Post the order confirmation to the customer. This is the posting event that creates CustConfirmJour/CustConfirmTrans — order entry itself does not produce them.',
        roles: ['CSR'],
        menuPaths: ['Sales and marketing > Sales orders > All sales orders'],
        docs: [
          {
            title: 'Confirm sales orders',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/sales-marketing/tasks/confirm-sales-orders',
          },
        ],
        pitfalls: [
          'CustTable.Blocked, CreditMax, MandatoryCreditLimit and CreditRating determine whether confirmation or posting is held — a configured credit check, not a manual approval on every order',
          'Confirming again adds a new CustConfirmJour row, so an order can have several confirmations: take the latest one',
        ],
        prerequisites: ['Sales order created', 'Confirmation print/Posting setup (Print management)'],
        tables: ['SalesTable', 'CustConfirmJour', 'CustConfirmTrans', 'CustConfirmSalesLink'],
        impact: {
          creates: ['CustConfirmJour', 'CustConfirmTrans', 'CustConfirmSalesLink'],
          doesNot: ['CustInvoiceJour', 'CustTrans', 'InventTrans'],
        },
        relations: [
          {
            from: 'CustConfirmJour',
            to: 'SalesTable',
            fields: ['CustConfirmJour.SalesId → SalesTable.SalesId'],
            note: 'Posting a sales order confirmation creates a CustConfirmJour header with CustConfirmTrans lines',
          },
          {
            from: 'CustConfirmTrans',
            to: 'CustConfirmJour',
            fields: ['CustConfirmTrans.ConfirmId → CustConfirmJour.ConfirmId', 'CustConfirmTrans.SalesId → SalesTable.SalesId'],
            note: 'Line detail for a sales order confirmation; one row per confirmed order line, with SalesId retained as order context',
          },
        ],
      },
      {
        id: 'pickpack',
        title: 'Pick / Pack / Ship',
        description: 'Reserve inventory, generate warehouse work orders, pick, pack, and ship goods to the customer.',
        roles: ['Warehouse'],
        menuPaths: [
          'Warehouse management > Work > All work',
          'Warehouse management > Shipments > All shipments',
          'Warehouse management > Loads > All loads',
        ],
        docs: [
          {
            title: 'Warehouse management overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/warehousing/warehouse-management-overview',
          },
          {
            title: 'Wave processing',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/warehousing/wave-processing',
          },
        ],
        pitfalls: [
          'Reservation hierarchy blocks batch/serial from being auto-reserved',
          'Wave template or work template not configured for the warehouse',
          'Location directive not covering the item type or zone',
          'The packing slip moves the existing InventTrans row to Deducted; reservation and picking changed its status before. Only a partial delivery splits the row'],
        prerequisites: ['Location directives', 'Work templates', 'Wave templates'],
        tables: ['WHSWorkTable', 'WHSWorkLine', 'WHSShipmentTable', 'WHSLoadTable', 'InventTrans', 'InventTransOrigin', 'WMSPickingRoute', 'CustPackingSlipJour', 'CustPackingSlipTrans', 'CustPackingSlipVersion', 'InventTransPosting'],
        impact: {
          creates: ['WHSLoadTable', 'WHSShipmentTable', 'WHSWorkTable', 'WHSWorkLine', 'CustPackingSlipJour', 'CustPackingSlipTrans', 'CustPackingSlipVersion', 'InventTransPosting'],
          doesNot: ['CustInvoiceJour', 'CustTrans'],
        },
        relations: [
          {
            from: 'WHSWorkLine',
            to: 'WHSWorkTable',
            fields: ['WHSWorkLine.WorkId → WHSWorkTable.WorkId'],
            note: 'Work lines belong to a work order header',
          },
          {
            from: 'WHSWorkTable',
            to: 'WHSShipmentTable',
            fields: ['WHSWorkTable.ShipmentId → WHSShipmentTable.ShipmentId'],
            note: 'Work is generated for a specific outbound shipment',
          },
          {
            from: 'WHSShipmentTable',
            to: 'WHSLoadTable',
            fields: ['WHSShipmentTable.LoadId → WHSLoadTable.LoadId'],
            note: 'One or more shipments are consolidated onto a load for transport planning',
          },
          {
            from: 'WHSWorkTable',
            to: 'SalesTable',
            fields: ['WHSWorkTable.OrderNum = SalesTable.SalesId'],
            note: 'Work is traceable back to the originating sales order',
          },
          {
            from: 'WHSWorkLine',
            to: 'InventTransOrigin',
            fields: ['WHSWorkLine.InventTransId → InventTransOrigin.InventTransId'],
            note: 'There is no direct WHSWorkLine → InventTrans FK. Work lines carry the inventory transaction id, and InventTransOrigin is the identity record that ties it to the item, dimensions and source document',
          },
          {
            from: 'InventTrans',
            to: 'InventTransOrigin',
            fields: ['InventTrans.InventTransOrigin → InventTransOrigin.RecId'],
            note: 'The second hop of the path: InventTrans references InventTransOrigin by RecId, so WHSWorkLine → InventTransOrigin → InventTrans reaches the inventory transactions. StatusIssue goes Picked → Sold when the invoice is posted',
          },
          {
            from: 'CustPackingSlipJour',
            to: 'SalesTable',
            fields: ['CustPackingSlipJour.SalesId = SalesTable.SalesId'],
            note: 'Posted delivery note header created when goods are physically shipped to the customer; has financial impact on inventory (COGS posting)',
          },
          {
            from: 'CustPackingSlipTrans',
            to: 'CustPackingSlipJour',
            fields: ['CustPackingSlipTrans.PackingSlipId = CustPackingSlipJour.PackingSlipId', 'CustPackingSlipTrans.SalesId = SalesTable.SalesId'],
            note: 'Line detail for a delivery note; one row per shipped item line',
          },
          {
            from: 'CustPackingSlipTrans',
            to: 'InventTransOrigin',
            fields: ['CustPackingSlipTrans.InventTransId → InventTransOrigin.InventTransId'],
            note: 'Shipped lines reach InventTrans through InventTransOrigin by inventory transaction id, not by a direct FK',
          },
        ],
      },
      {
        id: 'invoice',
        title: 'Post Invoice',
        description: 'Generate and post a customer invoice — from a sales order or as a free-text invoice — creating the AR subledger (CustTrans) and the general-ledger entries.',
        roles: ['AR'],
        menuPaths: [
          'Sales and marketing > Sales orders > All sales orders',
          'Accounts receivable > Invoices > All free text invoices',
        ],
        docs: [
          {
            title: 'Customer invoicing',
            url: 'https://learn.microsoft.com/dynamics365/finance/accounts-receivable/configure-customer-invoices',
          },
          {
            title: 'Sales tax overview',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/indirect-taxes-overview',
          },
        ],
        pitfalls: [
          'Posting profile missing for the customer group — invoice post will error',
          'Sales tax group / item tax group mismatch produces wrong tax amount',
          'CustInvoiceTable/CustInvoiceLine are pending free-text invoice records; CustInvoiceJour/CustInvoiceTrans are posted invoice records. Free-text invoices are not sourced from SalesTable/SalesLine',
          'Posting an invoice can also settle it: automatic settlement against an open credit writes CustSettlement, and a method of payment that pays on invoice also writes BankAccountTrans',
        ],
        prerequisites: ['Customer posting profiles', 'Sales tax codes and groups'],
        tables: ['CustInvoiceJour', 'CustInvoiceTrans', 'CustInvoiceTable', 'CustInvoiceLine', 'CustTrans', 'TaxTrans', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry', 'SpecTrans', 'TaxTable', 'TaxGroupHeading', 'TaxItemGroupHeading'],
        impact: {
          creates: ['CustInvoiceJour', 'CustInvoiceTrans', 'CustTrans', 'TaxTrans', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry', 'GeneralJournalAccountEntry'],
        },
        relations: [
          {
            from: 'CustInvoiceJour',
            to: 'SalesTable',
            fields: ['CustInvoiceJour.SalesId → SalesTable.SalesId'],
            note: 'Posted invoice header references the originating sales order; free-text invoices leave SalesId empty',
          },
          {
            from: 'CustInvoiceTrans',
            to: 'CustInvoiceJour',
            fields: ['CustInvoiceTrans.ParentRecId → CustInvoiceJour.RecId'],
            note: 'Invoice lines belong to their posted invoice header via ParentRecId',
          },
          {
            from: 'CustInvoiceTrans',
            to: 'SalesTable',
            fields: ['CustInvoiceTrans.SalesId = SalesTable.SalesId'],
            note: 'Each invoice line traces back to the originating sales order',
          },
          {
            from: 'CustInvoiceLine',
            to: 'CustInvoiceTable',
            fields: ['CustInvoiceLine.ParentRecId → CustInvoiceTable.RecId'],
            note: 'Pending free-text invoice lines belong to their unposted CustInvoiceTable header; posting moves them to CustInvoiceJour/CustInvoiceTrans',
          },
          {
            from: 'CustInvoiceJour',
            to: 'CustTrans',
            fields: ['CustTrans.Invoice = CustInvoiceJour.InvoiceId', 'CustTrans.AccountNum = CustInvoiceJour.InvoiceAccount'],
            note: 'Posting creates an open CustTrans debit record; it stays open until payment and settlement close it. The AR account is the invoiced account, which may differ from the ordering account',
          },
          {
            from: 'CustInvoiceJour',
            to: 'SubledgerVoucherGeneralJournalEntry',
            fields: ['CustInvoiceJour.LedgerVoucher → SubledgerVoucherGeneralJournalEntry.Voucher'],
            note: 'Match the posted AR voucher to the subledger/GL bridge; preserve company context when matching',
          },
          {
            from: 'SubledgerVoucherGeneralJournalEntry',
            to: 'GeneralJournalEntry',
            fields: ['SubledgerVoucherGeneralJournalEntry.GeneralJournalEntry → GeneralJournalEntry.RecId'],
            note: 'The subledger voucher resolves to exactly one posted GL journal header',
          },
          {
            from: 'GeneralJournalAccountEntry',
            to: 'GeneralJournalEntry',
            fields: ['GeneralJournalAccountEntry.GeneralJournalEntry → GeneralJournalEntry.RecId'],
            note: 'Debit/credit lines of the posted GL voucher — the AR control account debit and the revenue/tax credits',
          },
          {
            from: 'CustTrans',
            to: 'TaxTrans',
            fields: ['TaxTrans.Voucher = CustTrans.Voucher'],
            note: 'Tax transactions share the same voucher number as the AR customer transaction',
          },
          {
            from: 'TaxTrans',
            to: 'TaxTable',
            fields: ['TaxTrans.TaxCode = TaxTable.TaxCode'],
            note: 'Tax code (TaxTable) is assigned to SalesLine and CustInvoiceLine via TaxGroup; TaxTrans.TaxCode references TaxTable.TaxCode for each posted tax transaction',
          },
          {
            from: 'CustTable',
            to: 'TaxGroupHeading',
            fields: ['CustTable.TaxGroup = TaxGroupHeading.TaxGroup', 'SalesLine.TaxGroup = TaxGroupHeading.TaxGroup'],
            note: 'Sales tax group (TaxGroupHeading) is assigned to a customer, vendor, or order header; TaxGroup field on SalesLine/CustInvoiceLine references TaxGroupHeading.TaxGroup',
          },
          {
            from: 'SalesLine',
            to: 'TaxItemGroupHeading',
            fields: ['SalesLine.TaxItemGroup = TaxItemGroupHeading.TaxItemGroup'],
            note: 'Item sales tax group (TaxItemGroupHeading) is assigned to items or order lines; TaxItemGroup field on SalesLine/CustInvoiceLine references TaxItemGroupHeading.TaxItemGroup',
          },
        ],
        approvals: ['Invoice review workflow (optional)'],
      },
      {
        id: 'returns',
        title: 'Process Return / Credit Note',
        optional: true,
        description: 'Optional branch: the customer returns goods or the invoice is corrected. A return order is a SalesTable row with SalesType = Return Order, and the posted correction shows up as a credit note against the original invoice.',
        roles: ['Sales', 'Warehouse', 'AR'],
        menuPaths: [
          'Sales and marketing > Sales returns > All return orders',
        ],
        docs: [
          {
            title: 'Returns overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/sales-marketing/sales-returns',
          },
        ],
        pitfalls: [
          'The disposition code on the line decides what happens to the goods, such as credit only, scrap or replace',
          'The credit note of a return order is a new CustInvoiceJour row with negative amounts. ReversedRecId stays empty; it is filled only when a posted free text invoice is canceled',
        ],
        prerequisites: ['Return reason codes', 'Original posted invoice (for a credit note)'],
        tables: ['SalesTable', 'SalesLine', 'ReturnReasonCode', 'CustInvoiceJour', 'CustInvoiceTrans', 'CustTrans', 'CustSettlement', 'InventTrans', 'CustPackingSlipJour', 'CustPackingSlipTrans', 'InventTransPosting', 'ReturnDispositionCode'],
        impact: {
          creates: ['SalesTable', 'SalesLine', 'CustInvoiceJour', 'CustInvoiceTrans', 'CustTrans', 'InventTrans', 'CustPackingSlipJour', 'CustPackingSlipTrans'],
          doesNot: ['VendTrans'],
        },
        relations: [
          {
            from: 'SalesTable',
            to: 'ReturnReasonCode',
            fields: ['SalesTable.ReturnReasonCodeId → ReturnReasonCode.ReasonCodeId'],
            note: 'A return order carries its reason code; ReturnStatus tracks the return lifecycle on the same SalesTable row',
          },
          {
            from: 'CustInvoiceJour',
            to: 'CustInvoiceJour',
            fields: ['CustInvoiceJour.ReversedRecId → CustInvoiceJour.RecId'],
            note: 'Filled when a posted free text invoice is canceled: the canceling invoice points to the original. A return order does not use it',
          },
          {
            from: 'SalesLine',
            to: 'ReturnDispositionCode',
            fields: ['SalesLine.ReturnDispositionCodeId → ReturnDispositionCode.DispositionCodeId'],
            note: 'What to do with the returned goods, set per line',
          },
        ],
      },
      {
        id: 'payment',
        title: 'Receive Payment',
        description: 'Enter, post, and settle customer payment against the open invoice, clearing the AR balance.',
        roles: ['AR'],
        menuPaths: [
          'Accounts receivable > Payments > Customer payment journal',
          'Accounts receivable > Customers > All customers',
        ],
        docs: [
          {
            title: 'Customer payment overview',
            url: 'https://learn.microsoft.com/dynamics365/finance/accounts-receivable/accounts-receivable',
          },
          {
            title: 'Settlement overview',
            url: 'https://learn.microsoft.com/dynamics365/finance/cash-bank-management/settlement-overview',
          },
        ],
        pitfalls: [
          'Method of payment not configured for the bank account',
          'Auto-settlement not enabled in AR parameters — payment posts but invoice stays open',
          'Bank reconciliation timing: payment posted but not yet matched on bank statement',
          'Open-item state lives in CustTransOpen, not on CustTrans — CustTrans has Closed, there is no Open field',
          'A payment can write TaxTrans too: when a cash discount lowers the sales tax, or when it settles a taxed prepayment',
        ],
        prerequisites: ['Bank account (BankAccountTable)', 'Method of payment'],
        tables: ['CustTrans', 'CustTransOpen', 'CustSettlement', 'SpecTrans', 'LedgerJournalTable', 'LedgerJournalTrans', 'BankAccountTable', 'BankAccountTrans', 'CashDisc', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry'],
        impact: {
          creates: ['LedgerJournalTable', 'LedgerJournalTrans', 'SpecTrans', 'CustTrans', 'CustSettlement', 'BankAccountTrans', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry'],
          doesNot: ['CustInvoiceJour'],
        },
        relations: [
          {
            from: 'LedgerJournalTrans',
            to: 'LedgerJournalTable',
            fields: ['LedgerJournalTrans.JournalNum → LedgerJournalTable.JournalNum'],
            note: 'Payment journal lines belong to the payment journal header',
          },
          {
            from: 'LedgerJournalTrans',
            to: 'CustTrans',
            fields: ['LedgerJournalTrans.Voucher → CustTrans.Voucher (after posting)'],
            note: 'Posting the payment journal creates a CustTrans credit record that offsets the invoice debit',
          },
          {
            from: 'CustTransOpen',
            to: 'CustTrans',
            fields: ['CustTransOpen.RefRecId → CustTrans.RecId'],
            note: 'CustTransOpen carries the open-item state — due date, amount still open, cash discount date and collection letter code — for the CustTrans transaction it references',
          },
          {
            from: 'CustSettlement',
            to: 'CustTrans',
            fields: ['CustSettlement.TransRecId → CustTrans.RecId (invoice transaction)', 'CustSettlement.OffsetRecid → CustTrans.RecId (payment transaction)'],
            note: 'CustSettlement is the linking record between the invoice CustTrans and payment CustTrans; settling closes both records',
          },
          {
            from: 'SpecTrans',
            to: 'CustTrans',
            fields: ['SpecTrans.SpecRecId + SpecTrans.SpecTableId → CustTrans.RecId (polymorphic — requires the table id pair and company context)'],
            badge: 'polymorphic — requires SpecTableId + SpecRecId + company',
            note: 'Polymorphic, not a direct FK: SpecTrans records which transactions a journal line marks for settlement, so SpecRecId/SpecTableId and RefRecId/RefTableId must be read as a pair together with SpecCompany/RefCompany',
          },
          {
            from: 'LedgerJournalTrans',
            to: 'BankAccountTable',
            fields: ['LedgerJournalTrans.PaymentAccount → BankAccountTable.AccountID'],
            note: 'Payment journal line specifies which bank account receives the cash (referenced via PaymentAccount/BankAccountId)',
          },
          {
            from: 'BankAccountTrans',
            to: 'BankAccountTable',
            fields: ['BankAccountTrans.AccountId = BankAccountTable.AccountID'],
            note: 'Each payment journal posting creates a BankAccountTrans row against the bank account',
          },
          {
            from: 'CustTrans',
            to: 'CashDisc',
            fields: ['CustTrans.CashDiscCode = CashDisc.CashDiscCode', 'VendTrans.CashDiscCode = CashDisc.CashDiscCode'],
            note: 'Cash discount schedule defining % discount if paid within N days; referenced by CustTrans and VendTrans during settlement',
          },
        ],
      },
      {
        id: 'collections',
        title: 'Manage Overdue Receivables',
        optional: true,
        description: 'Optional branch: the invoice is not paid by its due date. Collection letters and interest notes chase the overdue balance; recovery is still settled in the payment stage.',
        roles: ['AR', 'Controller'],
        menuPaths: [
          'Credit and collections > Collection letter > Create collection letters',
          'Credit and collections > Interest > Create interest notes',
        ],
        docs: [
          {
            title: 'Collections and credit in Accounts receivable',
            url: 'https://learn.microsoft.com/dynamics365/finance/accounts-receivable/collections-credit-accounts-receivable',
          },
          {
            title: 'Customer interest and collection letters',
            url: 'https://learn.microsoft.com/dynamics365/finance/accounts-receivable/tasks/process-collection-letters',
          },
        ],
        pitfalls: [
          'Collection letter sequence or interest code not configured — the posting run produces nothing',
          'Overdue is derived from CustTransOpen.DueDate, not from the invoice date — payment terms decide when an item becomes delinquent',
          'Creating a letter or interest note is not posting it. Posting adds a new CustTrans row for the interest or the letter fee, so the customer owes more',
        ],
        prerequisites: ['Collection letter sequences', 'Interest codes', 'Posting profiles'],
        tables: ['CustTrans', 'CustTransOpen', 'CustCollectionLetterJour', 'CustInterestJour', 'CustInterest', 'PaymTerm', 'CustCollectionLetterTrans', 'CustInterestTrans'],
        impact: {
          creates: ['CustCollectionLetterJour', 'CustCollectionLetterTrans', 'CustInterestJour', 'CustInterestTrans', 'CustTrans'],
          doesNot: ['CustInvoiceJour', 'CustSettlement'],
        },
        relations: [
          {
            from: 'CustTransOpen',
            to: 'CustTrans',
            fields: ['CustTransOpen.RefRecId → CustTrans.RecId'],
            note: 'Only open items are chased; CustTransOpen supplies the due date and the amount still outstanding',
          },
          {
            from: 'CustCollectionLetterJour',
            to: 'CustTable',
            fields: ['CustCollectionLetterJour.AccountNum → CustTable.AccountNum'],
            note: 'One collection letter journal row per customer per letter code, carrying the letter number, date and fee',
          },
          {
            from: 'CustInterestJour',
            to: 'CustTable',
            fields: ['CustInterestJour.AccountNum → CustTable.AccountNum'],
            note: 'Interest note posted against the customer for the overdue amount; PaymTermId holds the terms the interest was calculated from',
          },
        ],
      },
    ],
    edges: [
      { from: 'quote', to: 'so' },
      { from: 'so', to: 'confirm' },
      { from: 'confirm', to: 'pickpack' },
      { from: 'pickpack', to: 'invoice' },
      { from: 'invoice', to: 'payment' },
      { from: 'invoice', to: 'returns' },
      { from: 'invoice', to: 'collections' },
      { from: 'collections', to: 'payment' },
    ],
  },
  {
    id: 'p2p',
    title: 'Procure to Pay',
    summary: 'Request, purchase, receive, and pay vendors.',
    module: 'Procurement',
    stages: [
      {
        id: 'req',
        title: 'Create Requisition',
        description: 'Request items/services for approval.',
        roles: ['Buyer', 'CSR'],
        menuPaths: ['Procurement and sourcing > Purchase requisitions > All purchase requisitions'],
        docs: [
          {
            title: 'Purchase requisitions overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/procurement/purchase-requisitions-overview'
          }
        ],
        pitfalls: ['Financial dimensions missing', 'Catalog access not set',
          'PurchReqTableHistory stays empty after a plain save: rows arrive when a version is archived, during workflow approval or a change request',
          'Approval can create the purchase order at once: it depends on the purchasing policy for requisitions',
        ],
        prerequisites: ['Vendors and products released', 'Financial dimensions'],
        tables: ['PurchReqTable', 'PurchReqLine', 'VendTable', 'DimensionAttributeValueCombination', 'PurchReqTableHistory'],
        impact: {
          creates: ['PurchReqTable', 'PurchReqLine', 'PurchReqTableHistory'],
          doesNot: ['VendTrans'],
        },
        approvals: ['Requisition approval workflow']
      },
      {
        id: 'po',
        title: 'Issue Purchase Order',
        description: 'Convert approved req or create PO direct. Approval workflow commits the order internally; telling the supplier is a separate confirmation step, and the two are not the same event.',
        roles: ['Buyer'],
        menuPaths: ['Procurement and sourcing > Purchase orders > All purchase orders'],
        docs: [
          {
            title: 'Purchase orders overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/procurement/purchase-order-overview'
          }
        ],
        pitfalls: ['Vendor delivery terms missing', 'Ordering vendor and invoice vendor confused — OrderAccount and InvoiceAccount are separate FKs and may point at different vendors',
          'A line for a stocked item writes InventTrans with receipt status Ordered as soon as it is saved. With change management on, that waits until the order is approved',
          'PurchStatus says Open order from the start; approval and confirmation show in PurchTable.DocumentState',
        ],
        prerequisites: ['Vendor, terms, charges, taxes'],
        tables: ['PurchTable', 'PurchLine', 'VendTable', 'TaxGroupHeading', 'MarkupAutoTable', 'AgreementHeader', 'AgreementLine', 'PurchTableHistory', 'PurchLineHistory', 'InventTrans', 'VendPurchOrderJour'],
        impact: {
          creates: ['PurchTable', 'PurchLine', 'InventTrans'],
          doesNot: ['PurchTableHistory', 'VendTrans', 'VendPackingSlipJour'],
        },
        relations: [
          {
            from: 'PurchTable',
            to: 'VendTable',
            fields: ['PurchTable.OrderAccount = VendTable.AccountNum'],
            badge: 'declared FK',
            note: 'OrderAccount identifies the supplier receiving the PO; InvoiceAccount identifies the vendor to invoice and may differ',
          },
          {
            from: 'PurchTable',
            to: 'VendTable',
            fields: ['PurchTable.InvoiceAccount = VendTable.AccountNum'],
            badge: 'declared FK',
            note: 'A second, independent vendor FK on the same header (AOT relation InvoiceVendor): with third-party billing the AP creditor is InvoiceAccount, not OrderAccount',
          },
          {
            from: 'PurchLine',
            to: 'InventTable',
            fields: ['PurchLine.ItemId = InventTable.ItemId'],
            note: 'PO line references released product',
          },
          {
            from: 'PurchTable',
            to: 'AgreementHeader',
            fields: ['PurchTable.MatchingAgreement = AgreementHeader.RecId'],
            note: 'A purchase order can be released against a purchase agreement; PurchTable.MatchingAgreement FK references AgreementHeader.RecId (purchase agreement classification) to inherit agreed pricing',
          },
          {
            from: 'AgreementLine',
            to: 'AgreementHeader',
            fields: ['AgreementLine.Agreement = AgreementHeader.RecId'],
            note: 'Each AgreementLine specifies a quantity or value commitment for one item under the parent AgreementHeader',
          },
        ],
        approvals: ['PO approval workflow']
      },
      {
        id: 'confirm',
        title: 'Confirm Purchase Order',
        description: 'Confirm the approved order and send it to the supplier. Each confirmation writes one VendPurchOrderJour row and moves PurchTable.DocumentState to Confirmed. There is no confirmation line table: unlike the sales side, the lines stay in PurchLine. With change management on, an amended order is versioned and needs approval and confirmation again.',
        roles: ['Buyer'],
        menuPaths: [
          'Procurement and sourcing > Purchase orders > All purchase orders',
          'Procurement and sourcing > Purchase orders > Purchase order confirmation > Purchase order confirmations',
        ],
        docs: [
          {
            title: 'Purchase orders overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/procurement/purchase-order-overview'
          }
        ],
        pitfalls: [
          'Looking for confirmed lines: the journal is header only (VendPurchOrderJour); use PurchLine, or PurchLineHistory when versions are kept',
          'Confirmed does not mean sent: DocumentState changes even when no document reached the supplier',
          'Post-confirmation amendment without change management reruns approval — where change management is on, each version is a PurchTableHistory/PurchLineHistory row',
          'A product receipt or invoice cannot be posted while DocumentState is not Confirmed',
        ],
        prerequisites: ['PO approved', 'Print management / vendor contact destination'],
        tables: ['PurchTable', 'PurchLine', 'PurchTableHistory', 'PurchLineHistory', 'VendPurchOrderJour'],
        impact: {
          creates: ['VendPurchOrderJour'],
          doesNot: ['VendPackingSlipJour', 'VendTrans', 'InventTrans'],
        },
        relations: [
          {
            from: 'PurchTable',
            to: 'PurchTableHistory',
            fields: ['PurchTableHistory.PurchId = PurchTable.PurchId'],
            badge: 'declared FK',
            note: 'With change management enabled each PO version is a dated history row (ValidFrom/ValidTo) against the same PurchId, not an overwrite of the live header',
          },
          {
            from: 'PurchLineHistory',
            to: 'PurchTableHistory',
            fields: ['PurchLineHistory.PurchId = PurchTableHistory.PurchId'],
            badge: 'declared FK',
            note: 'Line-level version history attaches to the header version by PurchId (AOT relation exists); the line number itself has no declared relation — pairing it with PurchLine.LineNumber is a business-key match',
          },
          {
            from: 'VendPurchOrderJour',
            to: 'PurchTable',
            fields: ['VendPurchOrderJour.PurchId = PurchTable.PurchId'],
            badge: 'declared FK',
            note: 'One row per confirmation, so an order that was changed and confirmed again has several',
          },
        ],
      },
      {
        id: 'receipt',
        title: 'Product Receipt',
        description: 'Receive goods/services and update on-hand. Posting the receipt is the action on the purchase order; the product receipt journal is the posted result you review afterwards.',
        roles: ['Warehouse'],
        menuPaths: ['Procurement and sourcing > Purchase orders > All purchase orders', 'Procurement and sourcing > Purchase orders > Receiving products > Product receipt'],
        docs: [
          {
            title: 'Product receipts against purchase orders',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/procurement/product-receipt-against-purchase-orders'
          }
        ],
        pitfalls: ['Unit mismatch vs invoice',
          'The receipt can post to the ledger: it does when VendParameters.PostPackingSlip is on, and always for standard cost and moving average items',
          'The receipt updates the InventTrans row of the PO line from Ordered to Received; a second row appears only when a partial receipt splits it',
        ],
        prerequisites: ['Item model group', 'Unit conversions'],
        tables: ['PurchTable', 'PurchLine', 'VendPackingSlipJour', 'VendPackingSlipTrans', 'InventTrans', 'VendPackingSlipVersion'],
        impact: {
          creates: ['VendPackingSlipJour', 'VendPackingSlipTrans', 'VendPackingSlipVersion'],
          doesNot: ['VendTrans', 'VendInvoiceJour', 'VendSettlement'],
        },
        relations: [
          {
            from: 'VendPackingSlipJour',
            to: 'PurchTable',
            fields: ['VendPackingSlipJour.PurchId = PurchTable.PurchId'],
            badge: 'declared FK',
            note: 'Posted receipt header belongs to the purchase order it was received against',
          },
        ],
      },
      {
        id: 'vendor-invoice',
        title: 'Vendor Invoice',
        description: 'Match invoice to receipt and post liabilities. Invoice matching can be disabled, two-way (PO/invoice), or three-way (PO/receipt/invoice), depending on the active configuration. Check vendor/item policy, invoice-matching parameters, and price/quantity tolerances; variance handling may warn or block posting. Posting creates the AP liability and clears receipt accrual as configured; review the posted voucher/GL lines afterwards.',
        roles: ['AP'],
        menuPaths: ['Accounts payable > Invoices > Pending vendor invoices'],
        docs: [
          {
            title: 'Vendor invoices overview',
            url: 'https://learn.microsoft.com/dynamics365/finance/accounts-payable/vendor-invoices-overview'
          }
        ],
        pitfalls: [
          'Tax code mismatch',
          'Vendor posting profile missing or invalid; invoice posting may fail',
          'Invoice match variance exceeds the configured tolerance or is blocked by policy',
          'VendInvoiceTrans.LineNum is a decimal LineNum, not the PO line number — match PO lines on PurchID + PurchaseLineLineNumber, and it is a field match, not a declared FK',
          'Active matching setup precedence is not documented here: confirm the effective policy in the target environment before diagnosing a failed match',
          'The amount still to pay is in VendTransOpen; VendTrans keeps the original invoice amount',
          'Posting an invoice can also settle it: automatic settlement against an open credit writes VendSettlement, and a method of payment that pays on invoice also writes BankAccountTrans',
        ],
        prerequisites: ['Vendor posting profiles', 'Tax groups', 'Invoice matching policy and tolerances'],
        tables: ['VendInvoiceJour', 'VendInvoiceTrans', 'VendTrans', 'TaxTrans', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'VendInvoiceInfoTable', 'VendInvoiceInfoLine', 'PurchTable', 'PurchLine', 'VendTable', 'VendItemMatchingPolicy', 'VendInvoiceMatching', 'VendParameters', 'VendTransOpen'],
        impact: {
          creates: ['VendInvoiceJour', 'VendInvoiceTrans', 'VendTrans', 'VendTransOpen', 'TaxTrans', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry', 'GeneralJournalAccountEntry'],
          doesNot: ['VendPackingSlipJour'],
        },
        relations: [
          {
            from: 'VendInvoiceTrans',
            to: 'PurchLine',
            fields: ['VendInvoiceTrans.PurchID = PurchLine.PurchId', 'VendInvoiceTrans.PurchaseLineLineNumber = PurchLine.LineNumber'],
            badge: 'field match — not a declared FK',
            note: 'Match PO id plus the real PO line number (both sides TradeLineNumber, Int64). VendInvoiceTrans.LineNum is a Real LineNum and is not the PO line number; no AOT relation exists for this pair',
          },
          {
            from: 'VendInvoiceJour',
            to: 'PurchTable',
            fields: ['VendInvoiceJour.PurchId = PurchTable.PurchId'],
            badge: 'declared FK',
            note: 'Posted vendor invoice header references the purchase order it was posted from',
          },
          {
            from: 'VendInvoiceInfoTable',
            to: 'PurchTable',
            fields: ['VendInvoiceInfoTable.PurchId = PurchTable.PurchId'],
            badge: 'declared FK',
            note: 'Pending vendor invoice header before posting; posting creates VendInvoiceJour',
          },
          {
            from: 'VendInvoiceInfoTable',
            to: 'VendTable',
            fields: ['VendInvoiceInfoTable.OrderAccount = VendTable.AccountNum'],
            badge: 'declared FK',
            note: 'Ordering/submitting vendor (AOT relation VendTable_OrderAccount); may differ from the invoice creditor',
          },
          {
            from: 'VendInvoiceInfoTable',
            to: 'VendTable',
            fields: ['VendInvoiceInfoTable.InvoiceAccount = VendTable.AccountNum'],
            badge: 'declared FK',
            note: 'Creditor/invoice vendor (AOT relation VendTable_InvoiceAccount) — the party the invoice actually credits',
          },
          {
            from: 'VendInvoiceInfoLine',
            to: 'VendInvoiceInfoTable',
            fields: ['VendInvoiceInfoLine.ParmId = VendInvoiceInfoTable.ParmId'],
            badge: 'declared FK',
            note: 'Pending invoice line to header via the posting session key; keep separate from the PO-line relation',
          },
          {
            from: 'VendInvoiceInfoLine',
            to: 'PurchLine',
            fields: ['VendInvoiceInfoLine.PurchLineRecId = PurchLine.RecId'],
            badge: 'declared FK',
            note: 'Valid declared FK from the pending invoice line to the PO line being invoiced',
          },
          {
            from: 'VendInvoiceJour',
            to: 'SubledgerVoucherGeneralJournalEntry',
            fields: ['VendInvoiceJour.LedgerVoucher = SubledgerVoucherGeneralJournalEntry.Voucher'],
            badge: 'field match — no declared AOT relation',
            note: 'Match the posted AP voucher to the subledger/GL bridge; preserve company context when matching',
          },
          {
            from: 'SubledgerVoucherGeneralJournalEntry',
            to: 'GeneralJournalEntry',
            fields: ['SubledgerVoucherGeneralJournalEntry.GeneralJournalEntry = GeneralJournalEntry.RecId'],
            badge: 'declared FK',
            note: 'The bridge points to the posted GL journal header',
          },
          {
            from: 'GeneralJournalAccountEntry',
            to: 'GeneralJournalEntry',
            fields: ['GeneralJournalAccountEntry.GeneralJournalEntry = GeneralJournalEntry.RecId'],
            badge: 'declared FK',
            note: 'GL account-entry lines provide the debit/credit detail for review',
          },
        ],
        approvals: ['Invoice approval workflow']
      },
      {
        id: 'returns',
        title: 'Return Order / Vendor Credit',
        optional: true,
        description: 'Optional branch: goods go back to the vendor or the invoice is corrected. The certain route is a return PO with negative quantities — confirm it, post product receipt for the return shipment, then post and settle the vendor credit note as applicable. TransactionReversalTrans is the generic reversal-lineage table (RefTableId + RefRecId); whether it stores AP invoice reversals in this build is unverified, so it is not modelled as an AP relation.',
        roles: ['Buyer', 'Warehouse', 'AP'],
        menuPaths: [
          'Procurement and sourcing > Purchase orders > All purchase orders',
          'Accounts payable > Invoices > Pending vendor invoices',
        ],
        docs: [
          {
            title: 'Create a purchase return order',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/procurement/tasks/create-purchase-return-order'
          },
        ],
        pitfalls: [
          'Return PO line quantities must be negative; a positive line is a new supply order, not a return',
          'VendInvoiceJour has no IsCorrection/ReversedRecId field in this build — a posted PO invoice is corrected with a vendor credit note, not by reversing the journal',
          'TransactionReversalTrans is generic; AP invoice usage is unverified, so do not report it as an AP reversal link',
        ],
        prerequisites: ['Original posted invoice or receipt', 'Return reason / disposition'],
        tables: ['PurchTable', 'PurchLine', 'VendPackingSlipJour', 'VendPackingSlipTrans', 'VendInvoiceJour', 'VendInvoiceTrans', 'VendTrans', 'VendSettlement'],
        impact: {
          creates: ['PurchTable', 'PurchLine', 'VendPackingSlipJour', 'VendPackingSlipTrans', 'VendInvoiceJour', 'VendInvoiceTrans', 'VendTrans', 'VendSettlement'],
        },
        relations: [
          {
            from: 'VendPackingSlipJour',
            to: 'PurchTable',
            fields: ['VendPackingSlipJour.PurchId = PurchTable.PurchId'],
            badge: 'declared FK',
            note: 'Posted return receipt belongs to the return PO',
          },
          {
            from: 'VendPackingSlipTrans',
            to: 'VendPackingSlipJour',
            fields: ['VendPackingSlipTrans.VendPackingSlipJour = VendPackingSlipJour.RecId'],
            badge: 'declared FK',
            note: 'Receipt lines under the posted receipt header',
          },
        ],
      },
      {
        id: 'vendor-payment',
        title: 'Vendor Payment',
        description: 'Propose and settle vendor payments. A payment proposal (VendPaymProposalEdit) generates and edits the payment journal from due open items; manual payment journal entry in Accounts payable > Payments > Vendor payment journal is a separate route to the same posting. Payment posts to bank/cash and settles the vendor open item.',
        roles: ['AP'],
        menuPaths: [
          'Accounts payable > Payments > Vendor payment journal',
        ],
        docs: [
          {
            title: 'Vendor payment overview',
            url: 'https://learn.microsoft.com/dynamics365/finance/cash-bank-management/tasks/vendor-payment-overview'
          }
        ],
        pitfalls: [
          'Method of payment / bank not set',
          'Settlement parameters wrong',
          'Open-item state lives in VendTransOpen, not on VendTrans — VendTrans has Closed, there is no Open field',
          'Payment proposal and manual journal are different entry routes; a proposal not transferred/posted leaves the journal unposted',
          'No BankAccountTrans row is expected when the offset account is a ledger account instead of a bank account',
        ],
        prerequisites: ['Bank account', 'Method of payment', 'Vendor terms'],
        tables: ['VendTrans', 'VendTransOpen', 'VendSettlement', 'LedgerJournalTable', 'LedgerJournalTrans', 'BankAccountTable', 'BankAccountTrans', 'GeneralJournalEntry'],
        impact: {
          creates: ['LedgerJournalTable', 'LedgerJournalTrans', 'VendTrans', 'VendSettlement', 'BankAccountTrans', 'GeneralJournalEntry'],
          doesNot: ['VendInvoiceJour', 'PurchTable'],
        },
        relations: [
          {
            from: 'VendTransOpen',
            to: 'VendTrans',
            fields: ['VendTransOpen.RefRecId = VendTrans.RecId'],
            badge: 'declared FK',
            note: 'Open-item due date and remaining amount live on VendTransOpen; the proposal and settlement run read this table, not a VendTrans.Open field',
          },
          {
            from: 'LedgerJournalTrans',
            to: 'LedgerJournalTable',
            fields: ['LedgerJournalTrans.JournalNum = LedgerJournalTable.JournalNum'],
            badge: 'declared FK',
            note: 'Payment journal lines belong to the payment journal header',
          },
          {
            from: 'LedgerJournalTrans',
            to: 'BankAccountTable',
            fields: ['LedgerJournalTrans.PaymentAccount = BankAccountTable.AccountID'],
            badge: 'declared FK',
            note: 'Payment journal line pays from / into this bank account',
          },
        ],
      }
    ],
    edges: [
      { from: 'req', to: 'po' },
      { from: 'po', to: 'confirm' },
      { from: 'confirm', to: 'receipt' },
      { from: 'receipt', to: 'vendor-invoice' },
      { from: 'vendor-invoice', to: 'vendor-payment' },
      { from: 'vendor-invoice', to: 'returns' },
      { from: 'returns', to: 'vendor-payment' }
    ]
  },
  {
    id: 'ptp',
    title: 'Plan to Produce',
    summary: 'Forecast, plan, firm, execute production, and cost it.',
    module: 'Production',
    stages: [
      {
        id: 'forecast',
        title: 'Forecast / Master Plan',
        description: 'Create demand forecasts and run master planning.',
        roles: ['Planner'],
        menuPaths: [
          'Master planning > Forecasting > Manual forecast entry > Demand forecast lines',
          'Master planning > Master planning > Run > Master planning',
        ],
        docs: [
          {
            title: 'Demand forecasting setup',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/master-planning/demand-forecasting-setup'
          }
        ],
        pitfalls: ['Coverage groups missing', 'Forecast model not selected',
          'Forecast lines count only when the master plan names the forecast model and has forecast demand switched on',
          'Planned orders live in ReqPO and are rebuilt by each planning run; nothing reaches ProdTable or PurchTable until you firm them',
        ],
        prerequisites: ['Coverage groups', 'Forecast model', 'Master plan'],
        tables: ['ForecastModel', 'ForecastSales', 'ReqPlan', 'ReqPlanSched', 'ReqPlanVersion', 'ReqTrans', 'ReqPO'],
        impact: {
          creates: ['ForecastSales', 'ReqTrans', 'ReqPO'],
          doesNot: ['ProdTable', 'PurchTable', 'InventTrans'],
        },
        relations: [
          {
            from: 'ReqTrans',
            to: 'ReqPlanVersion',
            fields: ['ReqTrans.PlanVersion = ReqPlanVersion.RecId'],
            badge: 'declared FK',
            note: 'Planned transactions belong to a master plan version (planning run); forecast lines feed planned orders',
          },
          {
            from: 'ReqPO',
            to: 'PurchTable',
            fields: ['ReqPO.PurchId = PurchTable.PurchId'],
            badge: 'declared FK',
            note: 'Planned purchase orders firm into POs; the planned order carries the PurchId it will firm into',
          },
          {
            from: 'ForecastSales',
            to: 'ForecastModel',
            fields: ['ForecastSales.ModelId = ForecastModel.ModelId'],
            badge: 'conditional FK — requires ForecastModel.Type = HeadingSub::Heading',
            note: 'Every demand forecast line belongs to a forecast model; the master plan consumes models, not loose lines. The relation fixes Type = Heading, so join with that predicate or sub-models come back too. ForecastSales.ModelId and ForecastModel.ModelId differ in EDT: ForecastModelHeadId on this side, ForecastModelId on the model',
          },
          {
            from: 'ReqPlan',
            to: 'ForecastModel',
            fields: ['ReqPlan.ForecastModelId = ForecastModel.ModelId'],
            badge: 'conditional FK — requires ForecastModel.Type = HeadingSub::Heading',
            note: 'The plan header names the forecast model it reduces against. ReqPlan.ForecastModelId has EDT ForecastModelHeadId — not a self-reference. ReqPlanSched and ReqPlanVersion are children of ReqPlan, not the header. The relation fixes ForecastModel.Type = Heading, so filter it or sub-models come back',
          },
        ],
      },
      {
        id: 'bom',
        title: 'BOM / Route',
        description: 'Model materials and operations.',
        roles: ['Production'],
        menuPaths: [
          'Product information management > Bills of materials and formulas > Bills of materials',
          'Production control > Setup > Routes > Operations',
        ],
        docs: [
          {
            title: 'Bills of materials and formulas',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/production-control/bill-of-material-bom'
          }
        ],
        pitfalls: ['Resource group capacity not set', 'BOM version not approved/activated',
          'Route version not approved and active: the production order then gets no operations',
          'Operations without cost categories give an estimate without operation cost',
        ],
        prerequisites: ['Resources, resource groups, calendars', 'Cost groups'],
        tables: ['BOMTable', 'BOMVersion', 'RouteVersion', 'RouteTable', 'RouteOpr', 'WrkCtrTable', 'ReqItemTable', 'InventTable', 'BOM', 'RouteOprTable', 'RouteCostCategory', 'WrkCtrResourceGroup'],
        impact: {
          creates: ['BOMTable', 'BOM', 'BOMVersion', 'RouteTable', 'RouteOpr', 'RouteVersion'],
          doesNot: ['ProdTable', 'ProdBOM', 'ProdRoute'],
        },
        relations: [
          {
            from: 'BOMVersion',
            to: 'BOMTable',
            fields: ['BOMVersion.BOMId = BOMTable.BOMId'],
            badge: 'declared FK',
            note: 'Approved/activated BOM versions reference the BOM header; BOM holds the component lines of one BOM id, and several versions can share that id',
          },
          {
            from: 'RouteOpr',
            to: 'RouteTable',
            fields: ['RouteOpr.RouteRelation = RouteTable.RouteId'],
            badge: 'conditional FK — requires RouteCode = Route',
            note: 'Operations tied to the route header; the AOT relation fixes RouteCode = RouteAll::Route, so an unfiltered navigation also returns the non-route rows of the same relation id',
          },
          {
            from: 'RouteVersion',
            to: 'InventTable',
            fields: ['RouteVersion.ItemId = InventTable.ItemId'],
            badge: 'declared FK',
            note: 'Route versions bind a route to an item for a date and quantity range; this is the item-to-route assignment',
          },
          {
            from: 'RouteVersion',
            to: 'RouteTable',
            fields: ['RouteVersion.RouteId = RouteTable.RouteId'],
            badge: 'declared FK',
            note: 'The route header a version versions; operations hang off RouteOpr under this route',
          },
        ],
      },
      {
        id: 'firm',
        title: 'Firm Planned Orders',
        description: 'Firm planned orders into real production, purchase, transfer, or journal documents (Master planning), then estimate and schedule that new production order before release (Production control). Two modules, two separate actions — not one screen.',
        roles: ['Planner', 'Production'],
        menuPaths: [
          'Master planning > Master planning > Run > Planned order firming',
          'Production control > Periodic tasks > Production order status update > Estimation',
          'Production control > Periodic tasks > Scheduling > Operations scheduling',
          'Production control > Periodic tasks > Scheduling > Job scheduling',
        ],
        docs: [
          {
            title: 'Planned orders and firming',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/master-planning/planning-optimization/planned-order-firming'
          }
        ],
        pitfalls: ['Planned order journal not set up for the order type', 'Estimation fails on missing cost categories',
          'Which documents appear depends on the planned order type: one order gives a production order, a purchase order, a transfer order or a transfer journal',
          'InventTrans rows exist from this moment, with status Ordered for the product and On order for the components. Nothing has moved yet',
          'Are there no ProdCalcTrans rows? Then the price calculation at firming and estimation is probably switched off for the site in the production parameters',
        ],
        prerequisites: ['Approved BOM/route and coverage setup', 'Number sequences for the firmed order type'],
        tables: ['ReqPlan', 'ReqTransFirmLog', 'ProdTable', 'PurchTable', 'InventTransferTable', 'InventJournalTable', 'ProdBOM', 'ProdRoute', 'ProdCalcTrans', 'PurchLine', 'InventTrans'],
        impact: {
          creates: ['ReqTransFirmLog', 'ProdTable', 'ProdBOM', 'ProdRoute', 'ProdCalcTrans', 'PurchTable', 'PurchLine', 'InventTransferTable', 'InventJournalTable', 'InventTrans'],
          doesNot: ['ProdJournalTable', 'WHSWorkTable', 'GeneralJournalEntry'],
        },
        relations: [
          {
            from: 'ReqTransFirmLog',
            to: 'ProdTable',
            fields: ['ReqTransFirmLog.InventTransId = ProdTable.InventTransId', 'ReqTransFirmLog.InventTransRefId = ProdTable.ProdId'],
            badge: 'polymorphic — requires InventTransType',
            note: 'Firmed production order; only rows with InventTransType = Production resolve here',
          },
          {
            from: 'ReqTransFirmLog',
            to: 'PurchTable',
            fields: ['ReqTransFirmLog.InventTransRefId = PurchTable.PurchId'],
            badge: 'polymorphic — requires InventTransType',
            note: 'Firmed purchase order; only rows with InventTransType = Purch resolve here',
          },
          {
            from: 'ReqTransFirmLog',
            to: 'InventTransferTable',
            fields: ['ReqTransFirmLog.InventTransRefId = InventTransferTable.TransferId'],
            badge: 'polymorphic — requires InventTransType',
            note: 'Firmed transfer order; only rows with InventTransType = TransferOrderReceive resolve here',
          },
          {
            from: 'ReqTransFirmLog',
            to: 'InventJournalTable',
            fields: ['ReqTransFirmLog.InventTransRefId = InventJournalTable.JournalId'],
            badge: 'polymorphic — requires InventTransType',
            note: 'Firmed inventory journal; only rows with InventTransType = InventTransfer resolve here',
          },
          {
            from: 'ReqTransFirmLog',
            to: 'ReqPlan',
            fields: ['ReqTransFirmLog.ReqPlanId = ReqPlan.ReqPlanId'],
            badge: 'declared FK',
            note: 'The firming log records which master plan the requirement was fired from; this is the evidence that firming happened',
          },
        ],
      },
      {
        id: 'release',
        title: 'Release to Warehouse',
        description: 'Release planned/firmed orders to execution.',
        roles: ['Production', 'Warehouse'],
        menuPaths: [
          'Production control > Production orders > All production orders',
          'Production control > Periodic tasks > Production order status update > Release',
        ],
        docs: [
          {
            title: 'Production process overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/production-control/production-process-overview'
          }
        ],
        pitfalls: ['Reservation hierarchies wrong', 'Route operation times missing',
          'No picking work after release: work is created only for warehouse-managed items, when the parameters release to the warehouse at this step, and after the wave has run',
        ],
        prerequisites: ['Route/BOM approved', 'Warehouse parameters set'],
        tables: ['ProdTable', 'ProdBOM', 'ProdRoute', 'WHSWorkTable', 'InventTrans'],
        impact: {
          creates: ['WHSWorkTable'],
          doesNot: ['ProdJournalTable', 'WHSLoadTable', 'GeneralJournalEntry'],
        },
        relations: [
          {
            from: 'ProdBOM',
            to: 'BOM',
            fields: ['ProdBOM.BOMRefRecId = BOM.RecId'],
            badge: 'declared FK',
            note: 'Production order BOM line references the BOM line it was copied from; BOM is the BOM line table, not a BOM version',
          },
          {
            from: 'ProdBOM',
            to: 'ProdTable',
            fields: ['ProdBOM.ProdId = ProdTable.ProdId'],
            badge: 'declared FK',
            note: 'Consumed component lines belong to the production order',
          },
          {
            from: 'ProdBOM',
            to: 'BOMVersion',
            fields: ['ProdBOM.BOMId = BOMVersion.BOMId'],
            badge: 'field match — not a declared FK',
            note: 'The BOM version the order was exploded from; ProdBOM has no declared relation to BOMVersion, only the shared BOMId EDT',
          },
          {
            from: 'ProdRoute',
            to: 'RouteOpr',
            fields: ['ProdRoute.RouteOprRefRecId = RouteOpr.RecId'],
            badge: 'declared FK',
            note: 'Route copied to production order; each production route line references the route operation it was copied from',
          },
          {
            from: 'ProdRoute',
            to: 'ProdTable',
            fields: ['ProdRoute.ProdId = ProdTable.ProdId'],
            badge: 'declared FK',
            note: 'Production route lines belong to the production order',
          },
          {
            from: 'WHSWorkTable',
            to: 'ProdTable',
            fields: ['WHSWorkTable.OrderNum = ProdTable.ProdId'],
            badge: 'conditional FK — requires WorkTransType (ProdTablePick vs ProdTablePut)',
            note: 'Two declared relations share OrderNum → ProdId: ProdTablePick and ProdTablePut. A bare navigation returns put-away work for a picking question, so filter WorkTransType',
          },
        ],
      },
      {
        id: 'execute',
        title: 'Execute / Report as Finished',
        description: 'Start, register, RAF, and end production.',
        roles: ['Production'],
        menuPaths: [
          'Production control > Production orders > All production orders',
          'Production control > Periodic tasks > Production order status update > Report as finished',
          'Production control > Adjustments > Picking list',
          'Production control > Adjustments > Route card',
        ],
        docs: [
          {
            title: 'Report production orders as finished',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/production-control/report-production-orders-as-finished'
          }
        ],
        pitfalls: ['Backflushing not set', 'License plate tracking mismatches',
          'Components missing from the picking list journal: automatic consumption takes only lines whose flushing principle matches the step (start or report as finished)',
          'Posting changes the status of the InventTrans rows that exist since the order was created; a partial quantity splits a row',
          'Report as finished with End job fails while picking work for the order is still open',
        ],
        prerequisites: ['Flushing principles', 'Operational resources and routes'],
        tables: ['ProdTable', 'ProdJournalTable', 'ProdJournalBOM', 'ProdJournalRoute', 'ProdJournalProd', 'ProdRouteJob', 'InventTrans', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry'],
        impact: {
          creates: ['ProdJournalTable', 'ProdJournalBOM', 'ProdJournalRoute', 'ProdJournalProd', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry'],
          doesNot: ['InventClosing', 'CustInvoiceJour'],
        },
        relations: [
          {
            from: 'ProdJournalBOM',
            to: 'ProdTable',
            fields: ['ProdJournalBOM.ProdId = ProdTable.ProdId'],
            badge: 'declared FK',
            note: 'Picking-list (BOM consumption) journal lines consume components for this production order',
          },
          {
            from: 'ProdJournalBOM',
            to: 'ProdJournalTable',
            fields: ['ProdJournalBOM.JournalId = ProdJournalTable.JournalId'],
            badge: 'conditional FK — requires JournalType (Picklist for a picking-list journal)',
            note: 'Consumption lines belong to a production journal header; the AOT relation fixes JournalType = Picklist, so an unfiltered navigation also returns RAF and other journal types',
          },
          {
            from: 'ProdJournalBOM',
            to: 'InventTransOrigin',
            fields: ['ProdJournalBOM.InventTransId = InventTransOrigin.InventTransId'],
            badge: 'field match — EDT mismatch',
            note: 'Component consumption posts an inventory issue through the transaction origin, but ProdJournalBOM.InventTransId is EDT InventTransIdBase and InventTransOrigin.InventTransId is InventTransId — no declared relation, expect misses',
          },
          {
            from: 'ProdJournalProd',
            to: 'ProdTable',
            fields: ['ProdJournalProd.ProdId = ProdTable.ProdId'],
            badge: 'declared FK',
            note: 'Production journals tied to order',
          },
          {
            from: 'ProdJournalProd',
            to: 'InventTransOrigin',
            fields: ['ProdJournalProd.InventTransId = InventTransOrigin.InventTransId'],
            badge: 'declared FK',
            note: 'RAF and consumption update inventory transactions via the inventory transaction origin',
          },
          {
            from: 'ProdJournalRoute',
            to: 'ProdRouteJob',
            fields: ['ProdJournalRoute.JobId = ProdRouteJob.JobId'],
            badge: 'declared FK',
            note: 'Route card lines report time and quantity against a specific route job; this is the operation-feedback link',
          },
          {
            from: 'ProdJournalRoute',
            to: 'ProdTable',
            fields: ['ProdJournalRoute.ProdId = ProdTable.ProdId'],
            badge: 'declared FK',
            note: 'Route card journal lines belong to the production order being reported',
          },
        ],
      },
      {
        id: 'cost',
        title: 'Cost and Close',
        description: 'End job, post cost, and reconcile variances.',
        roles: ['Controller'],
        menuPaths: [
          'Production control > Periodic tasks > Production order status update > End',
          'Inventory management > Periodic tasks > Closing and adjustment',
          'Production control > Inquiries and reports > Cost analysis reports > Cost estimates and costings',
        ],
        docs: [
          {
            title: 'Production order cost analysis',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/cost-management/production-order-cost-analysis'
          }
        ],
        pitfalls: ['Costing version not active', 'Inventory close blocked',
          'End is refused while a production journal of the order is not posted',
          'End changes the estimate rows in ProdCalcTrans to realized values; it does not add a second set',
        ],
        prerequisites: ['Costing version', 'Inventory close schedule'],
        tables: ['ProdCalcTrans', 'InventClosing', 'InventSettlement', 'InventTrans', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry', 'ProdTable', 'ProdJournalTable'],
        impact: {
          creates: ['InventClosing', 'InventSettlement', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry'],
          doesNot: ['ProdJournalTable', 'WHSWorkTable'],
        },
        relations: [
          {
            from: 'ProdCalcTrans',
            to: 'ProdTable',
            fields: ['ProdCalcTrans.TransRefId = ProdTable.ProdId', 'ProdCalcTrans.CollectRefProdId = ProdTable.CollectRefProdId'],
            badge: 'declared FK',
            note: 'Production costing by order. ProdCalcTrans has no ProdId field — the declared Table and CollectRefProdId relations carry both pairs. TransRefId EDT CostTransRefId; holds a ProdId only when TransRefType = Production',
          },
          {
            from: 'InventSettlement',
            to: 'InventClosing',
            fields: ['InventSettlement.Voucher = InventClosing.Voucher', 'InventSettlement.TransDate = InventClosing.TransDate'],
            badge: 'declared FK',
            note: 'The close run is the header and the settlements belong to it; the relation constrains both voucher and transaction date. Declared as a plain AxTableRelation (RelationshipType Association), not AxTableRelationForeignKey. Date EDTs differ: InventSettlement.TransDate is DatePosted, InventClosing.TransDate is TransDate',
          },
          {
            from: 'InventSettlement',
            to: 'InventTrans',
            fields: ['InventSettlement.TransRecId = InventTrans.RecId'],
            badge: 'declared FK',
            note: 'Each settlement row settles one inventory transaction',
          },
          {
            from: 'InventSettlement',
            to: 'SubledgerVoucherGeneralJournalEntry',
            fields: ['InventSettlement.Voucher = SubledgerVoucherGeneralJournalEntry.Voucher'],
            badge: 'field match — not a declared FK',
            note: 'Shared Voucher only — no AOT relation and no fk-map edge. Voucher only — not unique without VoucherDataAreaId + AccountingDate: InventSettlement.TransDate is EDT DatePosted while AccountingDate is TransDate, so a bare Voucher join crosses companies and dates. Use the next hop to reach the GL header',
          },
          {
            from: 'SubledgerVoucherGeneralJournalEntry',
            to: 'GeneralJournalEntry',
            fields: ['SubledgerVoucherGeneralJournalEntry.GeneralJournalEntry = GeneralJournalEntry.RecId'],
            badge: 'declared FK',
            note: 'The subledger/GL bridge row resolves to the GeneralJournalEntry header — this is the honest settlement-to-GL hop',
          },
        ],
      }
    ],
    edges: [
      { from: 'forecast', to: 'bom' },
      { from: 'bom', to: 'firm' },
      { from: 'firm', to: 'release' },
      { from: 'release', to: 'execute' },
      { from: 'execute', to: 'cost' }
    ]
  },
  {
    id: 'inv',
    title: 'Inventory & Costing',
    summary: 'Set up items, manage on-hand, move, count, and close.',
    module: 'Inventory',
    stages: [
      {
        id: 'setup',
        title: 'Item Setup',
        description: 'Dimensions, tracking, and storage policies.',
        roles: ['Warehouse', 'Controller'],
        menuPaths: ['Product information management > Products > Released products'],
        docs: [
          {
            title: 'Product information overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/pim/product-information'
          }
        ],
        pitfalls: ['Dimension group wrong for scenario', 'Tracking not aligned with WMS',
          'No item group on the released product: inventory journals for the item cannot be posted',
        ],
        prerequisites: ['Storage/tracking dimension groups', 'Item model group'],
        tables: ['InventTable', 'InventTableModule', 'InventModelGroup', 'InventModelGroupItem', 'InventDim', 'EcoResProduct', 'EcoResCategory', 'EcoResCategoryHierarchy', 'InventItemGroup', 'InventItemGroupItem', 'EcoResStorageDimensionGroupItem', 'EcoResTrackingDimensionGroupItem'],
        impact: {
          creates: ['EcoResProduct', 'InventTable', 'InventTableModule', 'InventModelGroupItem', 'InventItemGroupItem', 'EcoResStorageDimensionGroupItem', 'EcoResTrackingDimensionGroupItem'],
          doesNot: ['InventTrans', 'InventSum'],
        },
        relations: [
          {
            from: 'InventTable',
            to: 'EcoResProduct',
            fields: ['InventTable.Product → EcoResProduct.RecId'],
            badge: 'declared FK',
            note: 'Released product (per legal entity) links back to the shared global product definition. AOT relation EcoResProduct',
          },
          {
            from: 'InventTableModule',
            to: 'InventTable',
            fields: ['InventTableModule.ItemId → InventTable.ItemId'],
            badge: 'declared FK',
            note: 'Three rows per item (ModuleType 0 inventory, 1 purchase, 2 sales) carry module-specific unit, price, and discount. AOT relation InventTable',
          },
          {
            from: 'InventModelGroupItem',
            to: 'InventModelGroup',
            fields: ['InventModelGroupItem.ModelGroupId = InventModelGroup.ModelGroupId'],
            badge: 'declared FK',
            note: 'Item model group assigned per item (InventModelGroupItem); determines costing method (FIFO/StdCost/etc.) and physical/financial posting policy. AOT relation InventModelGroup also constrains ModelGroupDataAreaId as the legal-entity qualifier',
          },
          {
            from: 'InventModelGroupItem',
            to: 'InventTable',
            fields: ['InventModelGroupItem.ItemId = InventTable.ItemId'],
            badge: 'declared FK',
            note: 'The item-to-model-group assignment itself. AOT relation InventTable also constrains ItemDataAreaId as the company qualifier',
          },
          {
            from: 'EcoResCategory',
            to: 'EcoResCategoryHierarchy',
            fields: ['EcoResCategory.CategoryHierarchy = EcoResCategoryHierarchy.RecId'],
            badge: 'declared FK',
            note: 'Product category node in a hierarchy; products assigned via EcoResProductCategory. AOT relation EcoResCategoryHierarchy',
          },
          {
            from: 'InventItemGroupItem',
            to: 'InventItemGroup',
            fields: ['InventItemGroupItem.ItemGroupId = InventItemGroup.ItemGroupId'],
            badge: 'declared FK',
            note: 'Item group assigned per item (InventItemGroupItem); drives inventory posting profile and tax item groups. AOT relation InventItemGroup also constrains ItemGroupDataAreaId as the legal-entity qualifier',
          },
          {
            from: 'InventItemGroupItem',
            to: 'InventTable',
            fields: ['InventItemGroupItem.ItemId = InventTable.ItemId'],
            badge: 'declared FK',
            note: 'The item-to-item-group assignment itself. AOT relation InventTable also constrains ItemDataAreaId as the company qualifier',
          },
          {
            from: 'EcoResStorageDimensionGroupItem',
            to: 'InventTable',
            fields: ['EcoResStorageDimensionGroupItem.ItemId = InventTable.ItemId'],
            badge: 'declared FK',
            note: 'Which storage dimensions the item uses in this company. The tracking group is assigned in the same way',
          },
        ],
      },
      {
        id: 'onhand',
        title: 'On-hand and Reservations',
        description: 'Monitor availability and reservations.',
        roles: ['Warehouse', 'Sales', 'Planner'],
        menuPaths: ['Inventory management > Inquiries and reports > On-hand list'],
        docs: [
          {
            title: 'Inventory on-hand list',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/inventory/inventory-on-hand-list'
          }
        ],
        pitfalls: ['Reservation hierarchies conflicting', 'Negative stock is allowed or blocked by the item model group of the item, not by one company setting',
          'InventSum can keep rows with zero quantity: look at the quantities, not at whether a row exists',
        ],
        prerequisites: ['Reservation hierarchies', 'Item model group with the negative stock settings'],
        tables: ['InventSum', 'WHSInventReserve', 'InventDim', 'WHSReservationHierarchy', 'WHSReservationHierarchyElement'],
        impact: {
          doesNot: ['InventSum', 'WHSInventReserve', 'InventTrans'],
        },
        relations: [
          {
            from: 'InventSum',
            to: 'InventDim',
            badge: 'declared FK',
            note: 'On-hand summary per dimension. AOT relation InventDim, declared on InventDimId → inventDimId',
            fields: ['InventSum.InventDimId = InventDim.InventDimId']
          },
          {
            from: 'WHSInventReserve',
            to: 'InventDim',
            badge: 'declared FK',
            note: 'Warehouse reservation per LP/location. AOT relation InventDim is explicitly declared on InventDimId → inventDimId even though WHSInventReserve has no fk-map.json edge — the generated map omits the table, the source relation does not',
            fields: ['WHSInventReserve.InventDimId = InventDim.InventDimId']
          }
        ]
      },
      {
        id: 'movement',
        title: 'Transfer / Movement',
        description: 'Transfers across sites/warehouses/locations.',
        roles: ['Warehouse'],
        menuPaths: ['Inventory management > Inbound orders > Transfer order'],
        docs: [
          {
            title: 'Transfer orders',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/warehousing/create-transfer-order-from-warehouse-app'
          }
        ],
        pitfalls: ['The from-warehouse has no transit warehouse: the order cannot be saved, because the transit warehouse is required on it', 'Dimensions not aligned on transfer',
          'InventTrans rows exist from the moment the line is saved. Shipping and receiving change their status and add the rows for the transit warehouse',
        ],
        prerequisites: ['Transfer orders setup', 'In-transit settings'],
        tables: ['InventTransferTable', 'InventTransferLine', 'InventTrans', 'InventTransOrigin', 'WHSWorkTable', 'WHSLoadTable', 'InventTransferJour'],
        impact: {
          creates: ['InventTransferTable', 'InventTransferLine', 'InventTransOrigin', 'InventTrans', 'InventTransferJour'],
          doesNot: ['PurchTable', 'SalesTable', 'CustInvoiceJour'],
        },
        relations: [
          {
            from: 'InventTransferLine',
            to: 'InventTransferTable',
            fields: ['InventTransferLine.TransferId = InventTransferTable.TransferId'],
            badge: 'declared FK',
            note: 'Transfer line belongs to the transfer order header. AOT relation InventTransferTable',
          },
          {
            from: 'InventTransferLine',
            to: 'InventTransOrigin',
            fields: [
              'InventTransferLine.InventTransId = InventTransOrigin.InventTransId',
              'InventTransferLine.InventTransIdReceive = InventTransOrigin.InventTransId',
              'InventTransferLine.InventTransIdScrap = InventTransOrigin.InventTransId',
              'InventTransferLine.InventTransIdTransitFrom = InventTransOrigin.InventTransId',
              'InventTransferLine.InventTransIdTransitTo = InventTransOrigin.InventTransId'
            ],
            badge: 'declared FK',
            note: 'Each line carries one transaction id per role, assigned when the line is saved, all declared directly on InventTransferLine: AOT relations ShipmentInventTransOrigin (InventTransId), ReceiveInventTransOrigin (InventTransIdReceive), ScrapInventTransOrigin (InventTransIdScrap), TransitFromInventTransOrigin (InventTransIdTransitFrom), TransitToInventTransOrigin (InventTransIdTransitTo)',
          },
          {
            from: 'InventTrans',
            to: 'InventTransOrigin',
            fields: ['InventTrans.InventTransOrigin = InventTransOrigin.RecId'],
            badge: 'declared FK',
            note: 'Inventory transactions reach the transfer only through their origin record. AOT relation InventTransOrigin — there is no direct InventTrans ↔ InventTransferLine edge and no TransferId/ReferenceId join',
          },
          {
            from: 'WHSWorkTable',
            to: 'InventTransferTable',
            fields: ['WHSWorkTable.OrderNum = InventTransferTable.TransferId'],
            badge: 'conditional FK — requires WorkTransType = WHSWorkTransType::TransferIssue or WHSWorkTransType::TransferReceipt',
            note: 'If WMS, a transfer order generates warehouse work. Two AOT relations on the same field pair, gated by Fixed discriminator: TransferOrderIssue (WorkTransType = WHSWorkTransType::TransferIssue) and TransferOrderReciept (WorkTransType = WHSWorkTransType::TransferReceipt). Relation name spelled "Reciept" in AOT. No relation exists between InventTransferLine and WHSWorkTable',
          },
          {
            from: 'InventTransferJour',
            to: 'InventTransferTable',
            fields: ['InventTransferJour.TransferId = InventTransferTable.TransferId'],
            badge: 'declared FK',
            note: 'One row per posted shipment or receipt: the history of the order',
          },
        ]
      },
      {
        id: 'count',
        title: 'Cycle Counting',
        description: 'Count and reconcile on-hand.',
        roles: ['Warehouse', 'Controller'],
        menuPaths: ['Inventory management > Journal entries > Item counting > Counting'],
        docs: [
          {
            title: 'Cycle counting',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/warehousing/cycle-counting'
          }
        ],
        pitfalls: ['Counting journals blocked by open work', 'Thresholds not set',
          'The on-hand quantity changes when the counting journal is posted, not when the count is entered',
        ],
        prerequisites: ['Counting groups', 'Work policy'],
        tables: ['WHSCycleCountPlan', 'WHSWorkLineCycleCount', 'InventJournalTable', 'InventJournalTrans', 'InventCountGroup', 'InventTrans'],
        impact: {
          creates: ['WHSWorkLineCycleCount', 'InventJournalTable', 'InventJournalTrans', 'InventTrans'],
          doesNot: ['InventTransferTable', 'InventClosing'],
        },
        relations: [
          {
            from: 'WHSWorkLineCycleCount',
            to: 'WHSWorkTable',
            fields: ['WHSWorkLineCycleCount.WorkId = WHSWorkTable.WorkId'],
            badge: 'declared FK',
            note: 'Cycle count plans generate count work; counted quantities are posted via counting journals (InventJournalTable/InventJournalTrans). AOT relation WHSWorkTable',
          },
          {
            from: 'InventJournalTrans',
            to: 'InventTransOrigin',
            fields: [
              'InventJournalTrans.InventTransId = InventTransOrigin.InventTransId',
              'InventJournalTrans.InventTransIdFather = InventTransOrigin.InventTransId',
              'InventJournalTrans.InventTransIdReturn = InventTransOrigin.InventTransId',
              'InventJournalTrans.ToInventTransId = InventTransOrigin.InventTransId'
            ],
            badge: 'declared FK',
            note: 'Posting creates inventory transactions via the inventory transaction origin. Four declared roles, the primary being AOT relation InventTransOrigin (InventTransId); the alternates are ParentInventTransOrigin (InventTransIdFather), ReturnInventTransOrigin (InventTransIdReturn) and ToInventTransOrigin (ToInventTransId)',
          },
        ],
      },
      {
        id: 'close',
        title: 'Inventory Close',
        description: 'Close period and settle receipts/issues.',
        roles: ['Controller'],
        menuPaths: ['Inventory management > Periodic tasks > Closing and adjustment'],
        docs: [
          {
            title: 'Inventory close',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/cost-management/inventory-close'
          }
        ],
        pitfalls: [
          'Open orders do not stop the close. Their transactions are just not financially updated yet, so they are not settled',
          'Only one close or recalculation can run at a time',
          'After the close you cannot post inventory before the closing date, unless you reverse it',
        ],
        prerequisites: [
          'Open ledger period for the closing date',
          'Profit and loss accounts for inventory adjustment',
          'Receipts and issues of the period posted with their invoices',
        ],
        tables: ['InventSettlement', 'InventClosing', 'InventTrans', 'InventCostList', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry'],
        impact: {
          creates: ['InventClosing', 'InventSettlement', 'InventCostList', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry'],
          doesNot: ['InventJournalTable', 'InventTransferTable'],
        },
        relations: [
          {
            from: 'InventSettlement',
            to: 'InventTrans',
            fields: ['InventSettlement.TransRecId = InventTrans.RecId'],
            badge: 'declared FK',
            note: 'Close settles receipts/issues. AOT relation InventTrans',
          },
          {
            from: 'InventSettlement',
            to: 'InventClosing',
            fields: ['InventSettlement.Voucher = InventClosing.Voucher', 'InventSettlement.TransDate = InventClosing.TransDate'],
            badge: 'declared FK',
            note: 'The close run is the header and the settlements belong to it; the relation constrains both voucher and transaction date. Declared as a plain AxTableRelation (RelationshipType Association), not AxTableRelationForeignKey. Date EDTs differ: InventSettlement.TransDate is DatePosted, InventClosing.TransDate is TransDate',
          },
          {
            from: 'InventSettlement',
            to: 'SubledgerVoucherGeneralJournalEntry',
            fields: ['InventSettlement.Voucher = SubledgerVoucherGeneralJournalEntry.Voucher'],
            badge: 'field match — not a declared FK',
            note: 'Adjustments post to the ledger through the subledger/GL voucher bridge. No AOT relation in either direction and no fk-map edge: Voucher alone is unqualified and can cross companies and dates. The bridge also keys on VoucherDataAreaId + AccountingDate, which this row does not carry — use the InventClosing row for the close run, and InventSettlement.TransDate (EDT DatePosted) does not match AccountingDate (EDT TransDate), so treat any voucher-only match as unqualified',
          }
        ]
      }
    ],
    edges: [
      { from: 'setup', to: 'onhand' },
      { from: 'onhand', to: 'movement' },
      { from: 'movement', to: 'count' },
      { from: 'count', to: 'close' }
    ]
  },
  {
    id: 'proj',
    title: 'Project to Profit',
    summary: 'Quote, contract, deliver, and recognize revenue for projects.',
    module: 'Project',
    stages: [
      {
        id: 'proj-quote',
        title: 'Project Quotation',
        description: 'Scope and price the project quotation, complete its approval workflow, then confirm it from Periodic > Quotations and transfer some or all lines to a new or existing project; where needed, copy the quotation to a project forecast.',
        roles: ['Project', 'Sales'],
        menuPaths: [
          'Project management and accounting > Quotations > Project quotations',
          'Project management and accounting > Periodic > Quotations > Confirm quotation',
        ],
        docs: [
          {
            title: 'Project quotations',
            url: 'https://learn.microsoft.com/dynamics365/project-operations/prod-pma/project-quotations'
          }
        ],
        pitfalls: ['Funding source not set', 'Category setup incomplete',
          'Transfer to a new project creates the ProjTable row; confirming the quotation alone does not',
        ],
        prerequisites: ['Project groups', 'Categories', 'Funding sources'],
        tables: ['ProjTable', 'SalesQuotationTable', 'ProjGroup', 'ProjFundingSource', 'ProjInvoiceTable', 'SalesQuotationLine'],
        impact: {
          creates: ['SalesQuotationTable', 'SalesQuotationLine', 'ProjTable'],
          doesNot: ['ProjInvoiceJour', 'ProjCostTrans', 'ProjEmplTrans'],
        },
        relations: [
          {
            from: 'SalesQuotationTable',
            to: 'ProjTable',
            fields: ['SalesQuotationTable.ProjIdRef = ProjTable.ProjId'],
            badge: 'declared FK',
            note: 'Project quotation references the project it was transferred to or created against.',
          },
          {
            from: 'SalesQuotationTable',
            to: 'ProjInvoiceTable',
            fields: ['SalesQuotationTable.ProjInvoiceProjId = ProjInvoiceTable.ProjInvoiceProjId'],
            badge: 'declared FK',
            note: 'Project quotation references its project billing contract.',
          },
          {
            from: 'SalesQuotationLine',
            to: 'SalesQuotationTable',
            fields: ['SalesQuotationLine.QuotationId = SalesQuotationTable.QuotationId'],
            badge: 'declared FK',
            note: 'The lines that are priced and then transferred to the project or its forecast',
          },
        ],
        approvals: ['Quote approval workflow']
      },
      {
        id: 'proj-contract',
        title: 'Project Contract & WBS',
        description: 'Choose the project type and contract, define forecasts and budgets, then build and publish the WBS; project type determines downstream invoicing.',
        roles: ['Project'],
        menuPaths: ['Project management and accounting > Projects > All projects', 'Project management and accounting > Projects > Project contracts'],
        docs: [
          {
            title: 'Project contracts',
            url: 'https://learn.microsoft.com/dynamics365/project-operations/prod-pma/project-contracts'
          }
        ],
        pitfalls: ['WBS not published', 'Funding rules incomplete',
          'A fixed-price project without a linked revenue recognition project (ProjWIPTable) cannot recognize revenue later',
        ],
        prerequisites: ['Project type', 'Project contract', 'Funding rules', 'Forecasts and budgets', 'WBS'],
        tables: ['ProjTable', 'ProjInvoiceTable', 'ProjFundingSource', 'ProjPlanVersion', 'ProjPlanVersionDetail', 'ProjLineProperty', 'ProjGroup', 'ProjWIPTable'],
        impact: {
          creates: ['ProjInvoiceTable', 'ProjFundingSource', 'ProjTable', 'ProjPlanVersion', 'ProjPlanVersionDetail'],
          doesNot: ['ProjProposalJour', 'ProjInvoiceJour', 'ProjCostTrans'],
        },
        relations: [
          {
            from: 'ProjFundingSource',
            to: 'ProjInvoiceTable',
            fields: ['ProjFundingSource.ContractId = ProjInvoiceTable.ProjInvoiceProjId'],
            badge: 'declared FK',
            note: "Funding source ContractId is constrained to the project billing contract ProjInvoiceProjId.",
          },
          {
            from: 'ProjPlanVersionDetail',
            to: 'ProjTable',
            fields: ['ProjPlanVersionDetail.ProjId = ProjTable.ProjId'],
            badge: 'declared FK',
            note: 'WBS plan-version detail associates the hierarchy with its project.',
          },
          {
            from: 'ProjPlanVersionDetail',
            to: 'ProjPlanVersion',
            fields: ['ProjPlanVersionDetail.HierarchyId = ProjPlanVersion.HierarchyId'],
            badge: 'declared FK',
            note: 'Plain AxTableRelation field constraint (an association, not an AxTableRelationForeignKey): plan-version detail links to the task hierarchy in ProjPlanVersion.',
          },
          {
            from: 'ProjWIPTable',
            to: 'ProjTable',
            fields: ['ProjWIPTable.ProjId = ProjTable.ProjId'],
            badge: 'declared FK',
            note: 'The revenue recognition project behind a fixed-price project',
          },
        ],
      },
      {
        id: 'proj-exec',
        title: 'Execute & Track',
        description: 'Capture hours, expenses, and item consumption; complete required review, approval, and posting so project actuals are available for tracking and billing. Materials may flow through item requirements, purchase orders, and packing slips.',
        roles: ['Project'],
        menuPaths: [
          'Project management and accounting > Timesheets > All timesheets',
          'Project management and accounting > Periodic > Timesheets > Post all approved timesheets',
          'Project management and accounting > Journals > Hour',
          'Project management and accounting > Journals > Expense',
          'Project management and accounting > Journals > Item',
          'Project management and accounting > Transactions > Posted project transactions',
        ],
        docs: [
          {
            title: 'Project transactions overview',
            url: 'https://learn.microsoft.com/dynamics365/project-operations/prod-pma/overview-project-management-accounting'
          }
        ],
        pitfalls: ['Category validation failing', 'Resource not assigned', 'Transactions not approved or posted',
          'Hours missing on the project: a saved or submitted timesheet stays in TSTimesheet* tables, and ProjEmplTrans rows come only when it is approved and posted',
          'The batch job that posts timesheets skips a timesheet that fails the budget check',
        ],
        prerequisites: ['Categories allowed on project', 'Worker setup'],
        tables: ['ProjEmplTrans', 'ProjItemTrans', 'ProjCostTrans', 'HcmWorker', 'ProjCategory', 'ResResourceIdentifier', 'TSTimesheetTable', 'TSTimesheetLine', 'TSTimesheetTrans', 'ProjJournalTable', 'ProjJournalTrans'],
        impact: {
          creates: ['TSTimesheetTable', 'TSTimesheetLine', 'TSTimesheetTrans', 'ProjJournalTable', 'ProjJournalTrans', 'ProjEmplTrans', 'ProjCostTrans', 'ProjItemTrans'],
          doesNot: ['ProjProposalJour', 'ProjInvoiceJour'],
        },
        relations: [
          {
            from: 'ProjEmplTrans',
            to: 'HcmWorker',
            fields: ['ProjEmplTrans.Worker = HcmWorker.RecId'],
            badge: 'field match — not a declared FK',
            note: 'Hidden deprecated column (EDT ProjWorkerRecId); no AOT relation to HcmWorker in either direction, so this is a field-value match only. The live path from a timesheet line is ProjEmplTrans.Resource → ResResourceIdentifier, gated on RefTableId.'
          },
          {
            from: 'ProjEmplTrans',
            to: 'ResResourceIdentifier',
            badge: 'conditional FK — requires RefTableId = tableNum(HcmWorker)',
            note: 'ProjEmplTrans.Resource is a declared FK to ResResourceIdentifier.RecId, which is a generic (RefTableId, RefRecId) pointer; the worker is reached through the resource identifier only when RefTableId = tableNum(HcmWorker). There is no direct ProjEmplTrans → HcmWorker relation.',
            fields: ['ProjEmplTrans.Resource = ResResourceIdentifier.RecId']
          },
          {
            from: 'ProjEmplTrans',
            to: 'ProjTable',
            badge: 'declared FK',
            note: 'Posted employee transaction is associated with its project.',
            fields: ['ProjEmplTrans.ProjId = ProjTable.ProjId']
          },
          {
            from: 'TSTimesheetLine',
            to: 'TSTimesheetTable',
            fields: ['TSTimesheetLine.TimesheetNbr = TSTimesheetTable.TimesheetNbr'],
            badge: 'declared FK',
            note: 'One line per project and activity on the timesheet',
          },
          {
            from: 'ProjJournalTrans',
            to: 'ProjJournalTable',
            fields: ['ProjJournalTrans.JournalId = ProjJournalTable.JournalId'],
            badge: 'declared FK',
            note: 'Unposted hour and fee lines belong to a journal',
          },
        ]
      },
      {
        id: 'proj-invoice',
        title: 'Invoice (On-account/Progress)',
        description: 'Create and review invoice proposals; posting creates the customer invoice. Time-and-material billing selects eligible project transactions, while fixed-price billing uses on-account transactions or billing schedules. Revenue recognition is a separate process in the next stage.',
        roles: ['Project', 'AR'],
        menuPaths: [
          'Project management and accounting > Project invoices > Project invoice proposals',
          'Project management and accounting > Periodic > Project invoices > Create project invoice proposals',
          'Project management and accounting > Periodic > Project invoices > Post project invoice proposals',
          'Project management and accounting > Project invoices > Project invoices',
        ],
        docs: [
          {
            title: 'Manage project invoice proposals',
            url: 'https://learn.microsoft.com/en-us/dynamics365/project-operations/invoicing/format-update-project-invoice-proposals'
          }
        ],
        pitfalls: ['On-account setup missing', 'Retainage not configured',
          'A proposal is not an invoice: ProjInvoiceJour gets its row only when the proposal is posted',
          'Lines are split by transaction type (hours, expenses, items, on-account): a report on ProjInvoiceJour alone shows only headers',
          'On-account lines normally need ProjOnAccTrans rows that exist already, for example from the quotation transfer or the contract. Two cases create the rows with the proposal: billing rules on a fixed-price project, and customer retainers',
        ],
        prerequisites: ['On-account setup', 'Funding rules'],
        tables: ['ProjInvoiceTable', 'ProjInvoiceJour', 'ProjOnAccTrans', 'ProjProposalJour', 'ProjProposalEmpl', 'ProjProposalCost', 'ProjProposalItem', 'ProjProposalOnAcc', 'ProjInvoiceEmpl', 'ProjInvoiceCost', 'ProjInvoiceItem', 'ProjInvoiceOnAcc'],
        impact: {
          creates: ['ProjProposalJour', 'ProjProposalEmpl', 'ProjProposalCost', 'ProjProposalItem', 'ProjProposalOnAcc', 'ProjInvoiceJour', 'ProjInvoiceEmpl', 'ProjInvoiceCost', 'ProjInvoiceItem', 'ProjInvoiceOnAcc'],
          doesNot: ['ProjEmplTrans', 'ProjControlPeriodTrans'],
        },
        relations: [
          {
            from: 'ProjInvoiceJour',
            to: 'ProjInvoiceTable',
            fields: ['ProjInvoiceJour.ProjInvoiceProjId = ProjInvoiceTable.ProjInvoiceProjId'],
            badge: 'declared FK',
            note: 'Posted project invoice journal references the project billing contract.',
          },
          {
            from: 'ProjProposalJour',
            to: 'ProjInvoiceTable',
            fields: ['ProjProposalJour.ProjInvoiceProjId = ProjInvoiceTable.ProjInvoiceProjId'],
            badge: 'declared FK',
            note: 'A proposal is made per project contract',
          },
          {
            from: 'ProjProposalEmpl',
            to: 'ProjProposalJour',
            fields: ['ProjProposalEmpl.ProposalId = ProjProposalJour.ProposalId'],
            badge: 'declared FK',
            note: 'Hour lines on the proposal; the cost, item and on-account tables link the same way',
          },
          {
            from: 'ProjInvoiceEmpl',
            to: 'ProjInvoiceJour',
            fields: ['ProjInvoiceEmpl.ProjInvoiceId = ProjInvoiceJour.ProjInvoiceId', 'ProjInvoiceEmpl.InvoiceDate = ProjInvoiceJour.InvoiceDate'],
            badge: 'declared FK',
            note: 'Hour lines on the posted invoice; the other line tables link the same way',
          },
        ],
        approvals: ['Invoice approval workflow (optional)']
      },
      {
        id: 'proj-revrec',
        title: 'Revenue Recognition',
        description: "Use the project's cost-and-revenue profile and completion method to calculate and review revenue recognition, then post recognized revenue or deferrals. This is separate from invoice proposal posting.",
        roles: ['Controller'],
        menuPaths: [
          'Project management and accounting > Periodic > Revenue recognition > Create revenue recognition',
          'Project management and accounting > Periodic > Revenue recognition > Calculate revenue recognition',
          'Project management and accounting > Periodic > Revenue recognition > Post revenue recognition',
        ],
        docs: [
          {
            title: 'Recognize project revenue',
            url: 'https://learn.microsoft.com/en-us/dynamics365/guidance/business-processes/project-to-profit-recognize-project-revenue'
          }
        ],
        pitfalls: ['Allocation method wrong', 'Cost-and-revenue profile or completion method missing',
          'Create and calculate only fill ProjControlPeriodTable; ProjControlPeriodTrans and the ledger get rows when you post',
          'Posting does nothing for a revenue recognition project that is already eliminated',
          'Posting adds a ProjRevenueTrans row for recognized revenue that does not belong to one hour, expense or item. The completed contract principle skips this. Accrued cost in the estimate adds a ProjCostTrans row',
        ],
        prerequisites: ['Cost-and-revenue profile', 'Completion method', 'Revenue recognition project linked to the project', 'Project group rules'],
        tables: ['ProjRevenueTrans', 'ProjCostTrans', 'SubledgerVoucherGeneralJournalEntry', 'ProjTable', 'ProjWIPTable', 'ProjControlPeriodTable', 'ProjControlPeriodTrans', 'GeneralJournalEntry'],
        impact: {
          creates: ['ProjControlPeriodTable', 'ProjControlPeriodTrans', 'ProjRevenueTrans', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry'],
          doesNot: ['ProjInvoiceJour'],
        },
        relations: [
          {
            from: 'ProjRevenueTrans',
            to: 'ProjTable',
            badge: 'declared FK',
            note: 'Revenue transaction is associated with its project.',
            fields: ['ProjRevenueTrans.ProjId = ProjTable.ProjId']
          },
          {
            from: 'ProjRevenueTrans',
            to: 'SubledgerVoucherGeneralJournalEntry',
            badge: 'field match — not a declared FK',
            note: 'Voucher-field match only; standard metadata has no AOT relation in either direction.',
            fields: ['ProjRevenueTrans.VoucherJournal = SubledgerVoucherGeneralJournalEntry.Voucher']
          },
          {
            from: 'ProjControlPeriodTable',
            to: 'ProjWIPTable',
            fields: ['ProjControlPeriodTable.ProjId = ProjWIPTable.ProjId'],
            badge: 'declared FK',
            note: 'One row per period and version of the revenue recognition project',
          },
          {
            from: 'ProjControlPeriodTrans',
            to: 'ProjWIPTable',
            fields: ['ProjControlPeriodTrans.ProjId = ProjWIPTable.ProjId'],
            badge: 'declared FK',
            note: 'The amounts that were posted for the revenue recognition project',
          },
        ]
      }
    ],
    edges: [
      { from: 'proj-quote', to: 'proj-contract' },
      { from: 'proj-contract', to: 'proj-exec' },
      { from: 'proj-exec', to: 'proj-invoice' },
      { from: 'proj-invoice', to: 'proj-revrec' }
    ]
  },
  {
    id: 'rtr',
    title: 'Record to Report',
    summary: 'Set up the ledger, post daily and period-end journals, complete applicable revaluation, allocation, bank reconciliation, consolidation and reporting work, then control period and year-end close separately.',
    module: 'Finance',
    stages: [
      {
        id: 'gl-setup',
        title: 'GL & Calendar Setup',
        description: "Set up the legal-entity ledger's chart of accounts, main accounts, account structures, currencies, fiscal calendar, and financial dimensions that govern posting.",
        roles: ['Controller'],
        menuPaths: ['General ledger > Ledger setup > Ledger'],
        docs: [
          {
            title: 'Plan your chart of accounts',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/plan-chart-of-accounts'
          }
        ],
        pitfalls: ['Ledger assigned to the wrong chart of accounts or fiscal calendar', 'Account structure or dimension setup does not permit the intended postings',
          'A period exists twice: FiscalCalendarPeriod is shared, LedgerFiscalCalendarPeriod holds the open or closed status per ledger',
        ],
        prerequisites: ['Legal entity ledger', 'Chart of accounts and main accounts', 'Account structures and financial dimensions', 'Fiscal calendar and currencies'],
        tables: ['Ledger', 'LedgerChartOfAccounts', 'MainAccount', 'FiscalCalendar', 'FiscalCalendarPeriod', 'Currency', 'DimensionHierarchy', 'DimensionAttributeValueCombination', 'CompanyInfo', 'LedgerFiscalCalendarPeriod'],
        impact: {
          creates: ['Ledger', 'LedgerChartOfAccounts', 'MainAccount', 'FiscalCalendar', 'FiscalCalendarPeriod', 'LedgerFiscalCalendarPeriod'],
          doesNot: ['GeneralJournalEntry', 'GeneralJournalAccountEntry'],
        },
        relations: [
          {
            from: 'MainAccount',
            to: 'LedgerChartOfAccounts',
            badge: 'declared FK',
            note: 'Main account belongs to its chart of accounts.',
            fields: ['MainAccount.LedgerChartOfAccounts = LedgerChartOfAccounts.RecId']
          },
          {
            from: 'Ledger',
            to: 'LedgerChartOfAccounts',
            badge: 'declared FK',
            note: 'The legal-entity ledger selects a chart of accounts.',
            fields: ['Ledger.ChartOfAccounts = LedgerChartOfAccounts.RecId']
          },
          {
            from: 'Ledger',
            to: 'FiscalCalendar',
            badge: 'declared FK',
            note: 'The ledger uses this fiscal calendar.',
            fields: ['Ledger.FiscalCalendar = FiscalCalendar.RecId']
          },
          {
            from: 'Ledger',
            to: 'CompanyInfo',
            badge: 'declared FK',
            note: 'The ledger is associated with its legal-entity company record.',
            fields: ['Ledger.PrimaryForLegalEntity = CompanyInfo.RecId']
          },
        ],
      },
      {
        id: 'journals',
        title: 'Daily Journals',
        description: 'Create, validate, and post routine general journals using ledger accounts and dimensions; distinguish journal lines from the posted general-journal entry and account entries.',
        roles: ['Controller'],
        menuPaths: ['General ledger > Journal entries > General journals'],
        docs: [
          {
            title: 'Ledger and subledger accounting overview',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/ledger-subledger'
          }
        ],
        pitfalls: ['Journal is unbalanced or has an invalid account/dimension combination', 'Posting date falls in a period that is not open: it is on hold or closed', 'Required journal approval is incomplete',
          'Entering the journal writes LedgerJournalTable and LedgerJournalTrans; the general ledger tables get rows only at posting',
        ],
        prerequisites: ['Ledger and chart of accounts configured', 'Journal names', 'Posting period open for the posting date'],
        tables: ['LedgerJournalTable', 'LedgerJournalTrans', 'SubledgerVoucherGeneralJournalEntry', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'DimensionAttributeValueCombination', 'LedgerEntryJournal'],
        impact: {
          creates: ['LedgerJournalTable', 'LedgerJournalTrans', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry', 'LedgerEntryJournal'],
          doesNot: ['SubledgerJournalEntry', 'CustInvoiceJour', 'VendInvoiceJour'],
        },
        relations: [
          {
            from: 'LedgerJournalTrans',
            to: 'LedgerJournalTable',
            badge: 'declared FK',
            note: 'Journal lines belong to the journal header.',
            fields: ['LedgerJournalTrans.JournalNum = LedgerJournalTable.JournalNum']
          },
          {
            from: 'LedgerJournalTrans',
            to: 'SubledgerVoucherGeneralJournalEntry',
            badge: 'field match — not a declared FK',
            note: 'Voucher value match only; standard metadata has no declared relation for this pair.',
            fields: ['LedgerJournalTrans.Voucher = SubledgerVoucherGeneralJournalEntry.Voucher']
          },
          {
            from: 'SubledgerVoucherGeneralJournalEntry',
            to: 'GeneralJournalEntry',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation.',
            fields: ['SubledgerVoucherGeneralJournalEntry.GeneralJournalEntry = GeneralJournalEntry.RecId']
          },
          {
            from: 'GeneralJournalAccountEntry',
            to: 'GeneralJournalEntry',
            badge: 'declared FK',
            note: 'Posted account-entry lines belong to the general-journal entry header.',
            fields: ['GeneralJournalAccountEntry.GeneralJournalEntry = GeneralJournalEntry.RecId']
          },
          {
            from: 'GeneralJournalAccountEntry',
            to: 'DimensionAttributeValueCombination',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Association.',
            fields: ['GeneralJournalAccountEntry.LedgerDimension = DimensionAttributeValueCombination.RecId']
          },
          {
            from: 'GeneralJournalEntry',
            to: 'LedgerEntryJournal',
            fields: ['GeneralJournalEntry.LedgerEntryJournal = LedgerEntryJournal.RecId'],
            badge: 'declared FK',
            note: 'Leads from the posted entry back to the journal number it came from',
          },
        ],
        approvals: ['Journal approval workflow (only when configured)']
      },
      {
        id: 'bank-reconciliation',
        title: 'Bank Reconciliation',
        description: 'Reconcile legal-entity bank transactions to the bank statement, clear matched transactions, enter statement-only fees or interest, and post when the unreconciled balance is zero.',
        roles: ['Controller'],
        menuPaths: ['Cash and bank management > Bank statement reconciliation > Bank reconciliation'],
        docs: [
          {
            title: 'Reconcile a bank account',
            url: 'https://learn.microsoft.com/dynamics365/finance/cash-bank-management/reconcile-bank-account'
          }
        ],
        pitfalls: ['Pending-cancellation transactions block reconciliation', 'Unmatched transactions or statement-only entries keep the unreconciled balance from reaching zero', 'Reconciliation is cancelled or reversed out of chronological order',
          'Two features share the name: the older account reconciliation, and advanced bank reconciliation with imported statements (BankStmtISO* and BankReconciliation* tables)',
          'Matching alone posts nothing. Statement lines without a bank transaction, such as fees, get a new BankAccountTrans row and ledger entries, without a ledger journal. If the bank account clears bridged transactions automatically, reconciling also creates and posts a ledger journal for them',
        ],
        prerequisites: ['Bank account and bank statement details available', 'Bank transactions posted', 'Statement date and ending balance confirmed'],
        tables: ['BankAccountTable', 'BankAccountTrans', 'LedgerJournalTable', 'LedgerJournalTrans', 'BankReconciliationHeader', 'BankReconciliationMatching', 'BankStmtISOAccountStatement', 'BankStmtISOReportEntry'],
        impact: {
          creates: ['BankReconciliationHeader', 'BankReconciliationMatching', 'BankAccountTrans'],
        },
        optional: true,
        relations: [
          {
            from: 'BankReconciliationMatching',
            to: 'BankReconciliationHeader',
            fields: ['BankReconciliationMatching.BankReconciliationHeader = BankReconciliationHeader.RecId'],
            badge: 'declared FK',
            note: 'Each match belongs to one reconciliation',
          },
          {
            from: 'BankReconciliationHeader',
            to: 'BankAccountTable',
            fields: ['BankReconciliationHeader.AccountId = BankAccountTable.AccountID'],
            badge: 'declared FK',
            note: 'The bank account that is reconciled',
          },
          {
            from: 'BankStmtISOReportEntry',
            to: 'BankStmtISOAccountStatement',
            fields: ['BankStmtISOReportEntry.BankStmtISOAccountStatement = BankStmtISOAccountStatement.RecId'],
            badge: 'declared FK',
            note: 'Lines of the imported bank statement',
          },
        ],
      },
      {
        id: 'period-adjustments',
        title: 'Period-end Adjustments & Settlement',
        description: 'Review period-end accruals and adjustments, post the required journals, and complete ledger-account settlement and journalizing where used.',
        roles: ['Controller'],
        menuPaths: ['General ledger > Journal entries > General journals'],
        docs: [
          {
            title: 'Close the general ledger at period end',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/close-general-ledger-at-period-end'
          }
        ],
        pitfalls: ['Adjusting entry posted to the wrong period', 'Required supporting schedules or balances are incomplete', 'Settlement or journalizing omitted where the organization uses it'],
        prerequisites: ['Period-end balances reviewed', 'Required adjustment journals prepared', 'Target posting period open'],
        tables: ['LedgerJournalTable', 'LedgerJournalTrans', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry'],
        impact: {
          creates: ['LedgerJournalTable', 'LedgerJournalTrans', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry'],
          doesNot: ['SubledgerJournalEntry', 'FiscalCalendarPeriod'],
        },
      },
      {
        id: 'fx-revaluation',
        title: 'Foreign Currency Revaluation',
        description: "Revalue eligible foreign-currency general-ledger balances at period end, review the unrealized gain/loss preview, and post or reverse the result. Use AR, AP, or Bank revaluation for those modules' open items; exclude those control accounts from GL revaluation when the subledger revaluation posts them.",
        roles: ['Controller'],
        menuPaths: ['General ledger > Periodic tasks > Foreign currency revaluation'],
        docs: [
          {
            title: 'Foreign currency revaluation for General ledger',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/foreign-currency-revaluation-general-ledger'
          }
        ],
        pitfalls: ['Wrong rate date or exchange-rate type', 'The same AR, AP, or Bank control balance is revalued both in its subledger and in GL', 'Preview, legal-entity scope, or posting result not reviewed',
          'No ledger journal is created: look for the run and its reversal in LedgerExchAdjHist',
        ],
        prerequisites: ['Foreign-currency rates and ledger revaluation accounts configured', 'Eligible main accounts marked for revaluation', 'Target posting period open'],
        tables: ['Ledger', 'MainAccount', 'Currency', 'ExchangeRate', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'LedgerExchAdjHist', 'SubledgerVoucherGeneralJournalEntry'],
        impact: {
          creates: ['LedgerExchAdjHist', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry'],
          doesNot: ['LedgerJournalTable', 'LedgerJournalTrans', 'ExchangeRate'],
        },
        optional: true
      },
      {
        id: 'allocations',
        title: 'Allocations',
        description: 'Run configured ledger allocation rules for the period, review the generated allocation journal, and post it before final reporting.',
        roles: ['Controller'],
        menuPaths: ['General ledger > Allocations > Process allocation request'],
        docs: [
          {
            title: 'Ledger allocation rules',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/ledger-allocation-rules'
          }
        ],
        pitfalls: ['Wrong allocation basis or date interval', 'Destination account or dimension is invalid', 'Generated allocation journal is not reviewed or posted',
          'With the proposal option the request only creates the journal; GeneralJournalEntry rows follow when that journal is posted',
        ],
        prerequisites: ['Allocation rules and destination accounts/dimensions configured', 'Source balances available for allocation', 'Target posting period open'],
        tables: ['LedgerAllocationRule', 'LedgerJournalTable', 'LedgerJournalTrans', 'GeneralJournalEntry', 'GeneralJournalAccountEntry'],
        impact: {
          creates: ['LedgerJournalTable', 'LedgerJournalTrans'],
          doesNot: ['LedgerFiscalCalendarPeriod', 'SubledgerJournalEntry'],
        },
        optional: true
      },
      {
        id: 'consol',
        title: 'Consolidation & Elimination',
        description: 'Consolidate selected legal entities using configured account mapping and currency translation; separately configure, run, and review elimination journals when required.',
        roles: ['Controller'],
        menuPaths: ['Consolidations > Consolidate online'],
        docs: [
          {
            title: 'Prepare a legal entity for the consolidation process',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/prepare-company-for-consolidation'
          }
        ],
        pitfalls: ['Source balances changed after consolidation and results were not rerun', 'Currency translation or account mapping is wrong', 'Intercompany elimination is assumed automatic or its journal is not reviewed and posted',
          'Running a consolidation again replaces the earlier result for those companies and period, it does not add to it',
          'Consolidation itself uses no ledger journal; elimination rules selected in Consolidate online do create one',
        ],
        prerequisites: ['Source and consolidation legal entities configured', 'Fiscal periods and currency rates available', 'Main-account mapping configured where charts differ', 'Elimination company and rules configured when eliminations are required'],
        tables: ['LedgerConsolidateTemplate', 'LedgerConsolidateHist', 'MainAccount', 'ExchangeRate', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry'],
        impact: {
          creates: ['LedgerConsolidateHist', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry'],
          doesNot: ['LedgerConsolidateTemplate'],
        },
        relations: [
          {
            from: 'LedgerConsolidateHist',
            to: 'LedgerConsolidateTemplate',
            badge: 'declared FK',
            fields: ['LedgerConsolidateHist.ConsolidateTemplate = LedgerConsolidateTemplate.RecId'],
            note: 'The consolidation history record identifies the template used. AOT declares an AxTableRelation with a Field constraint (`xml_type=\'\'`), not an AxTableRelationForeignKey element.',
          },
        ],
        optional: true
      },
      {
        id: 'financial-reporting',
        title: 'Financial Reporting',
        description: 'Generate and review period-end financial statements from posted ledger balances; use Financial reporting for multi-company reporting when appropriate, and distinguish it from the General ledger Consolidate online run.',
        roles: ['Controller'],
        menuPaths: ['General ledger > Inquiries and reports > Financial reports'],
        docs: [
          {
            title: 'Financial reporting overview',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/financial-reporting-getting-started'
          }
        ],
        pitfalls: ['Statements are generated from stale or unreviewed ledger balances', 'Financial reporting consolidation is treated as the same run as Consolidate online',
          'A report never posts: a missing amount means a missing posting or a wrong report definition',
        ],
        prerequisites: ['Required period-end postings and adjustments complete', 'Financial report definitions and company/period context confirmed'],
        tables: ['GeneralJournalEntry', 'GeneralJournalAccountEntry', 'DimensionAttributeValueCombination', 'SubledgerVoucherGeneralJournalEntry'],
        impact: {
          doesNot: ['GeneralJournalEntry', 'GeneralJournalAccountEntry'],
        },
        optional: true
      },
      {
        id: 'close',
        title: 'Period Close Controls',
        description: 'After close work is complete, review and set the status for each ledger and fiscal-calendar period; use the Financial period close workspace to assign and track tasks, not as the period-status control.',
        roles: ['Controller'],
        menuPaths: ['General ledger > Period close > Ledger calendars', 'General ledger > Period close > Financial period close workspace', 'General ledger > Period close > Closing period adjustments'],
        docs: [
          {
            title: 'Financial period close workspace',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/financial-period-close-workspace'
          }
        ],
        pitfalls: ['Putting a period on hold before required postings finish', 'Permanently closing a period while later adjustments may still be needed', 'Treating task completion in the workspace as equivalent to ledger-period status',
          'Closing a period changes LedgerFiscalCalendarPeriod.Status and posts nothing. A closing sheet, under Closing period adjustments, does post ledger entries',
        ],
        prerequisites: ['Required subledger and ledger postings reconciled', 'Period-end review completed', 'Ledger and fiscal-period scope confirmed'],
        tables: ['LedgerFiscalCalendarPeriod', 'FiscalCalendarPeriod', 'Ledger', 'GeneralJournalEntry', 'LedgerClosingSheet'],
        impact: {
          doesNot: ['LedgerFiscalCalendarPeriod'],
        },
        relations: [
          {
            from: 'LedgerFiscalCalendarPeriod',
            to: 'FiscalCalendarPeriod',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation.',
            fields: ['LedgerFiscalCalendarPeriod.FiscalCalendarPeriod = FiscalCalendarPeriod.RecId']
          },
          {
            from: 'LedgerFiscalCalendarPeriod',
            to: 'Ledger',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation.',
            fields: ['LedgerFiscalCalendarPeriod.Ledger = Ledger.RecId']
          },
        ],
      },
      {
        id: 'year-end-close',
        title: 'Year-end Close',
        description: 'At fiscal year-end, run year-end close to transfer balance-sheet balances and profit-and-loss balances to retained earnings; closing transactions are optional, and the process can be rerun after adjusting entries.',
        roles: ['Controller'],
        menuPaths: ['General ledger > Period close > Year end close', 'General ledger > Ledger setup > Year-end close template setup'],
        docs: [
          {
            title: 'Year-end close',
            url: 'https://learn.microsoft.com/dynamics365/finance/general-ledger/year-end-close'
          }
        ],
        pitfalls: ['Template groups companies with different fiscal calendars', 'Retained-earnings account or dimension-transfer setup is wrong', 'Permanently closed status or rerun behavior is not reviewed before execution',
          'Running it again deletes the earlier opening and closing entries of that year and builds them new',
          'Closing entries appear only when LedgerParameters.PeriodClosingPosting is on; without it only opening balances are created',
        ],
        prerequisites: ['Year-end template contains only legal entities with the selected fiscal calendar', 'Retained-earnings main accounts and dimension-transfer rules reviewed', 'Adjusting-entry and rerun plan agreed'],
        tables: ['LedgerFiscalCalendarPeriod', 'FiscalCalendarPeriod', 'Ledger', 'GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry'],
        impact: {
          creates: ['GeneralJournalEntry', 'GeneralJournalAccountEntry', 'SubledgerVoucherGeneralJournalEntry'],
          doesNot: ['LedgerJournalTable', 'LedgerJournalTrans', 'LedgerFiscalCalendarPeriod'],
        },
        optional: true
      }
    ],
    edges: [
      { from: 'gl-setup', to: 'journals' },
      { from: 'journals', to: 'period-adjustments' },
      { from: 'period-adjustments', to: 'close' },
      { from: 'journals', to: 'bank-reconciliation' },
      { from: 'bank-reconciliation', to: 'close' },
      { from: 'period-adjustments', to: 'fx-revaluation' },
      { from: 'fx-revaluation', to: 'allocations' },
      { from: 'allocations', to: 'consol' },
      { from: 'consol', to: 'financial-reporting' },
      { from: 'financial-reporting', to: 'close' },
      { from: 'close', to: 'year-end-close' },
    ]
  },
  {
    id: 'hr',
    title: 'Hire to Retire',
    summary: 'Set up workers and positions, run onboarding processes, administer compensation, benefits and leave/absence, and manage offboarding when employment ends.',
    module: 'HR',
    stages: [
      {
        id: 'positions',
        title: 'Workers & Positions',
        description: 'Maintain worker and employment records, establish position hierarchies, and assign workers to positions through the assignment record.',
        roles: ['HR'],
        menuPaths: ['Human resources > Workers > Workers'],
        docs: [
          {
            title: 'Positions — Dynamics 365 Human Resources',
            url: 'https://learn.microsoft.com/dynamics365/human-resources/hr-personnel-positions'
          }
        ],
        pitfalls: [
          'Looking for a worker column on HcmPosition — it has none; the link is the HcmPositionWorkerAssignment record',
          'Employee or contractor is the field HcmEmployment.EmploymentType; HcmEmploymentEmployee and HcmEmploymentContractor only hold extra details for each kind',
          'Hiring a worker does not create a position or its place in the hierarchy: both must exist before you assign the worker',
        ],
        prerequisites: ['Worker/person setup', 'Employing legal entity', 'Position hierarchy setup'],
        tables: ['HcmWorker', 'HcmPosition', 'HcmEmployment', 'HcmPositionHierarchy', 'HcmPositionWorkerAssignment', 'HcmEmploymentEmployee', 'HcmEmploymentContractor', 'HcmEmploymentDetail'],
        impact: {
          creates: ['HcmWorker', 'HcmEmployment', 'HcmEmploymentDetail', 'HcmPositionWorkerAssignment', 'HcmPositionHierarchy'],
        },
        relations: [
          {
            from: 'HcmEmployment',
            to: 'HcmWorker',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation.',
            fields: ['HcmEmployment.Worker = HcmWorker.RecId']
          },
          {
            from: 'HcmEmployment',
            to: 'CompanyInfo',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation. Endpoint table only — no chip.',
            fields: ['HcmEmployment.LegalEntity = CompanyInfo.RecId']
          },
          {
            from: 'HcmWorker',
            to: 'DirPerson',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation.',
            fields: ['HcmWorker.Person = DirPerson.RecId']
          },
          {
            from: 'HcmPositionWorkerAssignment',
            to: 'HcmPosition',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation. The position-worker bridge — HcmPosition itself has no declared relation to HcmWorker.',
            fields: ['HcmPositionWorkerAssignment.Position = HcmPosition.RecId']
          },
          {
            from: 'HcmPositionWorkerAssignment',
            to: 'HcmWorker',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation.',
            fields: ['HcmPositionWorkerAssignment.Worker = HcmWorker.RecId']
          },
          {
            from: 'HcmPositionHierarchy',
            to: 'HcmPosition',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation. Child position edge.',
            fields: ['HcmPositionHierarchy.Position = HcmPosition.RecId']
          },
          {
            from: 'HcmPositionHierarchy',
            to: 'HcmPosition',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Association. Parent position edge — distinct from the Position edge.',
            fields: ['HcmPositionHierarchy.ParentPosition = HcmPosition.RecId']
          },
          {
            from: 'HcmPositionHierarchy',
            to: 'HcmPositionHierarchyType',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation. Endpoint table only — no chip.',
            fields: ['HcmPositionHierarchy.PositionHierarchyType = HcmPositionHierarchyType.RecId']
          },
          {
            from: 'HcmEmploymentEmployee',
            to: 'HcmEmployment',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation. Employee subtype, not a WorkerType value.',
            fields: ['HcmEmploymentEmployee.Employment = HcmEmployment.RecId']
          },
          {
            from: 'HcmEmploymentContractor',
            to: 'HcmEmployment',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation. Contractor subtype, not a WorkerType value.',
            fields: ['HcmEmploymentContractor.Employment = HcmEmployment.RecId']
          },
          {
            from: 'HcmEmploymentDetail',
            to: 'HcmEmployment',
            fields: ['HcmEmploymentDetail.Employment = HcmEmployment.RecId'],
            badge: 'declared FK',
            note: 'Start date, last day worked and employment status, valid by date',
          },
        ]
      },
      {
        id: 'onboard',
        title: 'Onboarding Processes',
        description: 'Set up onboarding checklists and their tasks, then start one for a new worker. Each start copies the template into a process with its own tasks.',
        roles: ['HR'],
        menuPaths: [
          'Human resources > Task management > Onboarding checklists',
          'Human resources > Task management > Onboarding setup'
        ],
        docs: [
          {
            title: 'Task management (onboarding, offboarding, transitions)',
            url: 'https://learn.microsoft.com/dynamics365/human-resources/hr-task-mgmt'
          }
        ],
        pitfalls: [
          'Status and due date of a task are on the shared BusinessProcessTask table; HcmOnboardProcessTask only adds the HR part',
          'Treating access provisioning as an HR table relation instead of a separate IT action',
          'Onboarding, offboarding and transition checklists share these tables: filter on BusinessProcessHeader.ProcessType',
        ],
        prerequisites: ['Applicable onboarding process template configured'],
        tables: ['HcmOnboardProcessHeader', 'HcmOnboardProcessTask', 'HcmOnboardLibraryTask', 'HcmOnboardTemplateTask', 'HcmOnboardTemplateAgentTasks', 'BusinessProcessHeader', 'BusinessProcessTask'],
        impact: {
          creates: ['BusinessProcessHeader', 'BusinessProcessTask', 'HcmOnboardProcessHeader', 'HcmOnboardProcessTask'],
          doesNot: ['HcmWorker', 'HcmEmployment'],
        },
        relations: [
          {
            from: 'HcmOnboardProcessHeader',
            to: 'BusinessProcessHeader',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Composition. Endpoint table only — no chip.',
            fields: ['HcmOnboardProcessHeader.ProcessHeader = BusinessProcessHeader.RecId']
          },
          {
            from: 'HcmOnboardProcessHeader',
            to: 'HcmEmployment',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Association.',
            fields: ['HcmOnboardProcessHeader.Employment = HcmEmployment.RecId']
          },
          {
            from: 'HcmOnboardProcessHeader',
            to: 'HcmWorker',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Association.',
            fields: ['HcmOnboardProcessHeader.OnboardedEmployee = HcmWorker.RecId']
          },
          {
            from: 'HcmOnboardProcessTask',
            to: 'HcmPosition',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Association.',
            fields: ['HcmOnboardProcessTask.AssignedPosition = HcmPosition.RecId']
          },
          {
            from: 'HcmOnboardProcessTask',
            to: 'BusinessProcessTask',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Composition. Endpoint table only — no chip.',
            fields: ['HcmOnboardProcessTask.Task = BusinessProcessTask.RecId']
          },
          {
            from: 'HcmOnboardLibraryTask',
            to: 'HcmPosition',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Association.',
            fields: ['HcmOnboardLibraryTask.AssignedPosition = HcmPosition.RecId']
          },
          {
            from: 'HcmOnboardLibraryTask',
            to: 'BusinessProcessLibraryTask',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Composition. Endpoint table only — no chip.',
            fields: ['HcmOnboardLibraryTask.LibraryTask = BusinessProcessLibraryTask.RecId']
          },
          {
            from: 'HcmOnboardTemplateTask',
            to: 'HcmPosition',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Association.',
            fields: ['HcmOnboardTemplateTask.AssignedPosition = HcmPosition.RecId']
          },
          {
            from: 'HcmOnboardTemplateTask',
            to: 'BusinessProcessTemplateTask',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Composition. Endpoint table only — no chip.',
            fields: ['HcmOnboardTemplateTask.TemplateTask = BusinessProcessTemplateTask.RecId']
          },
          {
            from: 'HcmOnboardTemplateAgentTasks',
            to: 'BusinessProcessTemplateHeader',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Composition. Endpoint table only — no chip.',
            fields: ['HcmOnboardTemplateAgentTasks.TemplateHeader = BusinessProcessTemplateHeader.RecId']
          }
        ],
        optional: true
      },
      {
        id: 'compensation',
        title: 'Compensation',
        description: 'Administer fixed and variable compensation plans, eligibility, and compensation events/processes; this is separate from benefit enrollment.',
        roles: ['HR'],
        menuPaths: [
          'Human resources > Compensation > Fixed compensation > Levels',
          'Human resources > Compensation > Variable compensation > Variable compensation plans',
          'Human resources > Compensation > Eligibility > Eligibility rules',
          'Human resources > Compensation > Process > Process results',
          'Human resources > Compensation > Process > Compensation processes',
        ],
        docs: [
          {
            title: 'Compensation plans overview',
            url: 'https://learn.microsoft.com/dynamics365/human-resources/hr-compensation-overview'
          }
        ],
        pitfalls: [
          'Using a compensation *Staging table as a business record — the business tables are the HRMComp* ones',
          'Merging plan administration with benefit enrollment; they are separate processes with separate eligibility',
          'Plans and eligibility alone give no result: HRMCompEvent and its lines appear when the compensation process runs',
        ],
        prerequisites: ['Relevant compensation plan and eligibility/event configuration'],
        tables: ['HRMCompFixedPlanTable', 'HRMCompVarPlanTable', 'HRMCompEligibility', 'HRMCompEvent', 'HRMCompProcess', 'HcmCompensationLevel', 'HRMCompEventLine'],
        impact: {
          creates: ['HRMCompEvent', 'HRMCompEventLine'],
          doesNot: ['HRMCompFixedPlanTable', 'HRMCompVarPlanTable', 'HRMCompEligibility'],
        },
        relations: [
          {
            from: 'HRMCompEvent',
            to: 'HRMCompProcess',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation.',
            fields: ['HRMCompEvent.ProcessId = HRMCompProcess.ProcessId']
          },
          {
            from: 'HRMCompEventLine',
            to: 'HRMCompEvent',
            fields: ['HRMCompEventLine.EventId = HRMCompEvent.EventId'],
            badge: 'declared FK',
            note: 'One line per worker and plan with the calculated amounts',
          },
        ],
        optional: true
      },
      {
        id: 'benefits',
        title: 'Benefits',
        description: 'Set up benefit plans, coverage options and eligibility rules in Benefits management, run eligibility, and enroll workers.',
        roles: ['HR'],
        menuPaths: [
          'Benefits management > Plans > Benefit plans',
          'Benefits management > Setup > Eligibility rules',
          'Benefits management > Processing > Enrollment eligibility processing',
          'Benefits management > Plans > Worker benefit plans',
        ],
        docs: [
          {
            title: 'Configure benefit plans',
            url: 'https://learn.microsoft.com/dynamics365/human-resources/hr-benefits-plans-setup'
          }
        ],
        pitfalls: [
          'Treating benefit eligibility as the same mechanism as compensation eligibility',
          'Two benefit models exist side by side. The older one uses HcmBenefit* tables and the menu Human resources > Benefits; its records do not show in Benefits management',
          'The Benefits management menu is hidden until the feature is switched on',
        ],
        prerequisites: [
          'Benefits management feature switched on',
          'Periods, programs, plan types and coverage options',
          'Eligibility rules on the plans',
        ],
        tables: ['BenefitPlan', 'BenefitPlanType', 'BenefitCoverageOption', 'BenefitEligibilityRule', 'BenefitPlanEmployee', 'HcmWorker'],
        impact: {
          creates: ['BenefitPlanEmployee'],
          doesNot: ['HRMCompEvent', 'HcmBenefitPlan'],
        },
        optional: true,
        relations: [
          {
            from: 'BenefitPlan',
            to: 'BenefitPlanType',
            fields: ['BenefitPlan.PlanType = BenefitPlanType.RecId'],
            badge: 'declared FK',
            note: 'Every plan has one type, such as medical or dental',
          },
          {
            from: 'BenefitPlanEmployee',
            to: 'BenefitPlan',
            fields: ['BenefitPlanEmployee.Plan = BenefitPlan.RecId'],
            badge: 'declared FK',
            note: 'The plan the worker is enrolled in',
          },
          {
            from: 'BenefitPlanEmployee',
            to: 'BenefitCoverageOption',
            fields: ['BenefitPlanEmployee.CoverageOption = BenefitCoverageOption.RecId'],
            badge: 'declared FK',
            note: 'Who is covered, for example employee only or family',
          },
          {
            from: 'BenefitPlanEmployee',
            to: 'HcmWorker',
            fields: ['BenefitPlanEmployee.Worker = HcmWorker.RecId'],
            badge: 'declared FK',
            note: 'One row per worker, plan and coverage period',
          },
        ],
      },
      {
        id: 'leave',
        title: 'Leave & Absence',
        description: 'Set up leave types and plans, enroll workers, let accrual fill their balance, and handle time off requests.',
        roles: ['HR'],
        menuPaths: [
          'Leave and absence > Manage leave > Time off requests',
          'Leave and absence > Manage leave > Accrue leave and absence plans',
          'Leave and absence > Setup > Leave and absence plans',
          'Leave and absence > Setup > Leave and absence types',
        ],
        docs: [
          {
            title: 'Configure leave and absence types',
            url: 'https://learn.microsoft.com/dynamics365/human-resources/hr-leave-and-absence-types'
          }
        ],
        pitfalls: [
          'No balance after enrollment: the balance is the sum of LeaveBankTransaction rows. Enrollment adds a Grant row with the grant of the plan tier, which can be zero; accruals come from the accrual job',
          'A saved or submitted request does not lower the balance: its LeaveBankTransaction rows come when the approved request is processed',
          'The older HcmLeaveType and HcmEmploymentLeave tables are not used by the Leave and absence module',
        ],
        prerequisites: [
          'Leave and absence types and plans',
          'Worker enrolled in a plan',
          'Work calendar for the worker',
        ],
        tables: ['LeaveType', 'LeavePlan', 'LeaveEnrollment', 'LeaveRequest', 'LeaveRequestDetail', 'LeaveBankTransaction', 'HcmWorker'],
        impact: {
          creates: ['LeaveEnrollment', 'LeaveRequest', 'LeaveRequestDetail', 'LeaveBankTransaction'],
          doesNot: ['HcmEmploymentLeave', 'HcmLeaveType'],
        },
        optional: true,
        relations: [
          {
            from: 'LeavePlan',
            to: 'LeaveType',
            fields: ['LeavePlan.Type = LeaveType.RecId'],
            badge: 'declared FK',
            note: 'The kind of leave the plan accrues',
          },
          {
            from: 'LeaveEnrollment',
            to: 'LeavePlan',
            fields: ['LeaveEnrollment.Plan = LeavePlan.RecId'],
            badge: 'declared FK',
            note: 'A worker accrues only for plans they are enrolled in',
          },
          {
            from: 'LeaveRequestDetail',
            to: 'LeaveRequest',
            fields: ['LeaveRequestDetail.Request = LeaveRequest.RecId'],
            badge: 'declared FK',
            note: 'One row per day and leave type',
          },
          {
            from: 'LeaveBankTransaction',
            to: 'LeaveType',
            fields: ['LeaveBankTransaction.LeaveType = LeaveType.RecId'],
            badge: 'declared FK',
            note: 'Every plus or minus on the balance, by leave type',
          },
          {
            from: 'LeaveRequest',
            to: 'HcmWorker',
            fields: ['LeaveRequest.Worker = HcmWorker.RecId'],
            badge: 'declared FK',
            note: 'The worker who asks for leave',
          },
        ],
      },
      {
        id: 'offboard',
        title: 'Offboarding',
        description: 'When employment ends, terminate the worker from the worker record. That end-dates the employment and position assignment. An offboarding checklist can guide the other tasks.',
        roles: ['HR', 'IT'],
        menuPaths: [
          'Human resources > Workers > Workers',
          'Human resources > Workers > Actions > Pending worker actions',
          'Human resources > Task management > Offboarding checklists',
        ],
        docs: [
          {
            title: 'Overview of the Terminate workers business process',
            url: 'https://learn.microsoft.com/dynamics365/guidance/business-processes/hire-to-retire-onboard-terminate-employment'
          }
        ],
        pitfalls: [
          'Terminate is a button on the worker page, not a menu page',
          'HcmEmploymentTerm holds the agreed terms of employment. It is not the termination, and it does not set final pay',
          'Treating security removal as a worker/security table relation; it is a separate IT action',
          'HcmWorkerAction and HcmWorkerActionTerminate get rows only when personnel actions are switched on; without them the termination changes the employment directly',
          'Termination sets the end date on HcmEmployment and keeps the row. A position assignment that starts after the end date is deleted, not ended',
        ],
        prerequisites: ['Termination decision/effective date', 'Applicable offboarding process template configured'],
        tables: ['HcmEmployment', 'HcmEmploymentDetail', 'HcmPositionWorkerAssignment', 'HcmWorkerAction', 'HcmWorkerActionTerminate', 'HcmWorkerRehire', 'BusinessProcessHeader', 'HcmEmploymentTerm'],
        impact: {
          creates: ['HcmEmploymentDetail', 'HcmWorkerRehire', 'HcmWorkerAction', 'HcmWorkerActionTerminate', 'BusinessProcessHeader'],
          doesNot: ['HcmEmploymentTerm', 'HcmEmployment'],
        },
        relations: [
          {
            from: 'HcmEmploymentTerm',
            to: 'HcmEmployment',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation.',
            fields: ['HcmEmploymentTerm.Employment = HcmEmployment.RecId']
          },
          {
            from: 'HcmEmploymentTerm',
            to: 'HcmAgreementTerm',
            badge: 'declared FK',
            note: 'Declared relation; relationship_type is Aggregation. Endpoint table only — no chip.',
            fields: ['HcmEmploymentTerm.AgreementTerm = HcmAgreementTerm.RecId']
          },
          {
            from: 'HcmWorkerAction',
            to: 'HcmWorker',
            fields: ['HcmWorkerAction.WorkerReference = HcmWorker.RecId'],
            badge: 'declared FK',
            note: 'The personnel action is about this worker',
          },
          {
            from: 'HcmWorkerRehire',
            to: 'HcmWorker',
            fields: ['HcmWorkerRehire.WorkerReference = HcmWorker.RecId'],
            badge: 'declared FK',
            note: 'Whether the worker may be hired again',
          },
        ],
        optional: true
      }
    ],
    edges: [
      { from: 'positions', to: 'onboard' },
      { from: 'positions', to: 'compensation' },
      { from: 'positions', to: 'benefits' },
      { from: 'positions', to: 'leave' },
      { from: 'positions', to: 'offboard' }
    ]
  },
  {
    id: 'service',
    title: 'Service Lifecycle',
    summary: 'Service objects and agreements support standalone-capable service orders; dispatch recurs, while service-order invoices and subscription fees remain separate outcomes.',
    module: 'Service',
    stages: [
      {
        id: 'installed-base',
        title: 'Service Objects (Installed Base)',
        description: 'Maintain the customer assets or products that can receive service, and their service-object relations; this setup exists independently of a service order.',
        roles: ['Service'],
        menuPaths: ['Service management > Setup > Service objects > Service objects'],
        docs: [
          {
            title: 'Service objects overview',
            url: 'https://learn.microsoft.com/en-us/dynamics365/supply-chain/service-management/service-objects'
          }
        ],
        pitfalls: ['Do not equate every service object with an inventory item or make setup mandatory for non-asset service orders.',
          'A new service object belongs to no agreement or order yet: SMAServiceObjectRelation rows come when you attach it to one',
        ],
        prerequisites: [
          'Service object group (required)',
          'Released item, only when the object is linked to one',
        ],
        tables: ['SMAServiceObjectTable', 'SMAServiceObjectRelation', 'SMAServiceObjectGroup'],
        impact: {
          creates: ['SMAServiceObjectTable'],
          doesNot: ['SMAServiceObjectRelation', 'InventTrans'],
        },
        relations: [
          {
            from: 'SMAServiceObjectTable',
            to: 'SMAServiceObjectGroup',
            fields: ['SMAServiceObjectTable.ServiceObjectGroup = SMAServiceObjectGroup.ServiceObjectGroup'],
            badge: 'declared FK',
            note: 'Every object needs a group',
          },
        ],
        optional: true
      },
      {
        id: 'agreement',
        title: 'Service Agreements',
        description: 'Define project-backed service coverage, agreement group, validity, and work lines; an agreement can generate service orders but is not required for every order.',
        roles: ['Service'],
        menuPaths: ['Service management > Service agreements > Service agreements'],
        docs: [
          {
            title: 'Develop and establish service agreements overview',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/service-management/service-agreements'
          }
        ],
        pitfalls: ['Service agreement group is missing', 'Agreement or line is suspended/stopped', 'Validity period does not cover the generated order',
          'An agreement alone gives no visits: service orders come from the job Create service orders',
        ],
        prerequisites: ['Project', 'Service agreement group', 'Service-object/item setup when coverage is object-specific'],
        tables: ['SMAAgreementTable', 'SMAAgreementLine', 'SMAServiceObjectRelation', 'ProjTable'],
        impact: {
          creates: ['SMAAgreementTable', 'SMAAgreementLine', 'SMAServiceObjectRelation'],
          doesNot: ['SMAServiceOrderTable', 'ProjInvoiceJour'],
        },
        relations: [
          {
            from: 'SMAAgreementLine',
            to: 'SMAAgreementTable',
            fields: ['SMAAgreementLine.AgreementId = SMAAgreementTable.AgreementId'],
            badge: 'declared FK',
            note: 'Composition — agreement line belongs to the agreement header.'
          },
          {
            from: 'SMAAgreementLine',
            to: 'SMAServiceObjectRelation',
            fields: ['SMAAgreementLine.ServiceObjectRelationId = SMAServiceObjectRelation.ServiceObjectRelationId'],
            badge: 'declared FK',
            note: 'Association — identifies the covered service-object relation.'
          },
          {
            from: 'SMAAgreementLine',
            to: 'SMAServiceObjectTable',
            fields: ['SMAAgreementLine.ServiceObjectId = SMAServiceObjectTable.ServiceObjectId'],
            badge: 'declared FK',
            note: 'Association — identifies the service object covered by the line.'
          },
          {
            from: 'SMAAgreementLine',
            to: 'SMAServiceTask',
            fields: ['SMAAgreementLine.ServiceTaskId = SMAServiceTask.ServiceTaskId'],
            badge: 'declared FK',
            note: 'Association — classifies the agreement work. Endpoint only; no chip, no tableDef.'
          },
          {
            from: 'SMAAgreementLine',
            to: 'ProjTable',
            fields: ['SMAAgreementLine.ProjId = ProjTable.ProjId'],
            badge: 'declared FK',
            note: 'Association — project used for agreement-line posting.'
          },
          {
            from: 'SMAAgreementLine',
            to: 'InventTable',
            fields: ['SMAAgreementLine.ItemId = InventTable.ItemId'],
            badge: 'declared FK',
            note: 'Association — item for item-type agreement work.'
          },
          {
            from: 'SMAAgreementTable',
            to: 'SMAServiceObjectRelation',
            fields: ['SMAAgreementTable.AgreementId = SMAServiceObjectRelation.RelKeyId'],
            badge: 'conditional FK — requires SMAServiceObjectRelation.RelTableId = tableNum(SMAAgreementTable)',
            note: 'Association — polymorphic service-object relation. RelTableId (system field) discriminates the owning table, so the agreement link applies only when RelTableId is SMAAgreementTable; the key is stored in RelKeyId.'
          }
        ],
        optional: true
      },
      {
        id: 'service-order',
        title: 'Service Orders',
        description: 'Create a customer-site service visit with one or more hour, item, expense, or fee lines. Orders can originate from an agreement or be created individually; this is the operational hub.',
        roles: ['Service'],
        menuPaths: ['Service management > Service orders > Service orders',
          'Service management > Perform periodic tasks > Service orders > Create service orders',
        ],
        docs: [
          {
            title: 'Service orders',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/service-management/service-orders'
          }
        ],
        pitfalls: ['An order without an agreement is refused unless the service parameters allow unattached service orders; then the order needs a project instead', 'Item requirements require a project', 'Do not treat service-order invoice lines as a direct CustInvoiceTrans join',
          'A project of type Time, a header project or an inactive project is refused on the order',
        ],
        prerequisites: ['Customer and project context', 'An agreement and applicable agreement period only when agreement-linked', 'Service-object setup only when servicing an identified object'],
        tables: ['SMAServiceOrderTable', 'SMAServiceOrderLine', 'CustTable', 'ProjTable', 'smmActivities'],
        impact: {
          creates: ['SMAServiceOrderTable', 'SMAServiceOrderLine', 'smmActivities'],
          doesNot: ['ProjEmplTrans', 'ProjInvoiceJour', 'CustInvoiceJour'],
        },
        relations: [
          {
            from: 'SMAServiceOrderTable',
            to: 'SMAAgreementTable',
            fields: ['SMAServiceOrderTable.AgreementId = SMAAgreementTable.AgreementId'],
            badge: 'declared FK',
            note: 'Association — originating agreement when present. Standalone orders leave this empty.'
          },
          {
            from: 'SMAServiceOrderTable',
            to: 'CustTable',
            fields: ['SMAServiceOrderTable.CustAccount = CustTable.AccountNum'],
            badge: 'declared FK',
            note: 'Association — customer receiving service.'
          },
          {
            from: 'SMAServiceOrderTable',
            to: 'ProjTable',
            fields: ['SMAServiceOrderTable.ProjId = ProjTable.ProjId'],
            badge: 'declared FK',
            note: 'Association — project context for service-order posting.'
          },
          {
            from: 'SMAServiceOrderTable',
            to: 'SMAStageTable',
            fields: ['SMAServiceOrderTable.StageId = SMAStageTable.StageId'],
            badge: 'declared FK',
            note: 'Association — current order stage.'
          },
          {
            from: 'SMAServiceOrderLine',
            to: 'SMAServiceOrderTable',
            fields: ['SMAServiceOrderLine.ServiceOrderId = SMAServiceOrderTable.ServiceOrderId'],
            badge: 'declared FK',
            note: 'Composition — each line belongs to its service-order header.'
          },
          {
            from: 'SMAAgreementLine',
            to: 'SMAServiceOrderLine',
            fields: ['SMAAgreementLine.AgreementId = SMAServiceOrderLine.AgreementId', 'SMAAgreementLine.AgreementLineNum = SMAServiceOrderLine.AgreementLineNum'],
            badge: 'conditional FK — requires agreement linkage (AgreementId + AgreementLineNum populated)',
            note: 'Association — declared on SMAAgreementLine pointing to SMAServiceOrderLine. Applies only to agreement-based orders; standalone service orders carry no agreement line.'
          }
        ]
      },
      {
        id: 'dispatch',
        title: 'Dispatch and Monitor',
        description: 'Use the dispatch board to review service-activity status, assigned workers, service times, and activities not yet dispatched; this is recurring monitoring/scheduling, not a one-time transaction gate.',
        roles: ['Service'],
        menuPaths: ['Service management > Perform periodic tasks > Dispatch board'],
        docs: [
          {
            title: 'Dispatch board',
            url: 'https://learn.microsoft.com/en-us/dynamics365/supply-chain/service-management/dispatch-board'
          }
        ],
        pitfalls: ['Do not make dispatch a mandatory predecessor to every billing action; the board is revisited as activities change.',
          'A visit is missing on the board: it shows only hour lines with a worker who is in a dispatch team, and only when the order stage and activity category match the service parameters',
          'Moving or assigning a visit changes smmActivities, not the service order',
        ],
        prerequisites: ['Service activities exist', 'Dispatch-team worker assignments and technician availability are maintained'],
        tables: ['SMAServiceOrderTable', 'SMADispatchTeamTable', 'SMADispatchWorkerSetup', 'smmActivities'],
        impact: {
          doesNot: ['SMAServiceOrderTable', 'SMAServiceOrderLine', 'ProjEmplTrans'],
        },
        relations: [
          {
            from: 'SMADispatchWorkerSetup',
            to: 'SMADispatchTeamTable',
            fields: ['SMADispatchWorkerSetup.DispatchTeamId = SMADispatchTeamTable.DispatchTeamId'],
            badge: 'declared FK',
            note: 'Association — worker/team assignment. DispatchTeamDataAreaId carries company context.'
          }
        ],
        optional: true
      },
      {
        id: 'service-bill',
        title: 'Invoice Service Orders',
        description: 'Complete and post service-order transactions through the associated project/service invoicing process. Keep this outcome separate from recurring subscription-fee billing.',
        roles: ['Service', 'AR'],
        menuPaths: ['Service management > Service orders > Service orders ready for posting', 'Service management > Perform periodic tasks > Service orders > Post service orders', 'Project management and accounting > Project invoices > Project invoice proposals'],
        docs: [
          {
            title: 'Service orders',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/service-management/service-orders'
          }
        ],
        pitfalls: ['Do not add a direct SMAServiceOrderLine > CustInvoiceTrans row without a probe', 'Post service orders does not create subscription fees; they come from Create subscription fee and can be on the same project invoice',
          'Post service orders skips lines that are not signed off, and orders in a stage that does not allow posting',
          'The four journal names in the service parameters must be filled before you post',
        ],
        prerequisites: ['Completed service-order lines and project context', 'Required posting setup'],
        tables: ['SMAServiceOrderTable', 'SMAServiceOrderLine', 'CustInvoiceTrans', 'ProjEmplTrans', 'ProjCostTrans', 'ProjItemTrans', 'ProjRevenueTrans', 'ProjProposalJour', 'ProjInvoiceJour', 'ProjJournalTable', 'ProjJournalTrans'],
        impact: {
          creates: ['ProjJournalTable', 'ProjJournalTrans', 'ProjEmplTrans', 'ProjCostTrans', 'ProjItemTrans', 'ProjRevenueTrans', 'ProjProposalJour', 'ProjInvoiceJour'],
          doesNot: ['SMAServiceOrderTable', 'SMASubscriptionTable'],
        },
        relations: [],
        approvals: ['Invoice approval workflow (optional)'],
        optional: true
      },
      {
        id: 'subscription-billing',
        title: 'Service Subscription Fees',
        description: 'Maintain subscriptions and their recurring fee periods as a separate project-based invoicing stream; the fee transactions are invoiced to the customer.',
        roles: ['Service', 'AR'],
        menuPaths: ['Service management > Service subscriptions > All service subscriptions', 'Service management > Perform periodic tasks > Service subscriptions > Create subscription fee'],
        docs: [
          {
            title: 'Service subscriptions',
            url: 'https://learn.microsoft.com/dynamics365/supply-chain/service-management/service-subscriptions'
          }
        ],
        pitfalls: ['Each fee is a ProjRevenueTrans row with the subscription id on it; there is no separate fee table',
          'No fee is created when the billing period of the subscription group has no lines in the chosen dates',
        ],
        prerequisites: [
          'Active project',
          'Subscription group with a billing period',
        ],
        tables: ['SMASubscriptionTable', 'SMASubscriptionGroup', 'ProjRevenueTrans', 'ProjTable'],
        impact: {
          creates: ['SMASubscriptionTable', 'ProjRevenueTrans'],
          doesNot: ['SMAServiceOrderTable', 'CustInvoiceTrans'],
        },
        relations: [
          {
            from: 'SMASubscriptionTable',
            to: 'SMASubscriptionGroup',
            fields: ['SMASubscriptionTable.GroupId = SMASubscriptionGroup.GroupId'],
            badge: 'declared FK',
            note: 'The group decides how often a fee is created',
          },
          {
            from: 'ProjRevenueTrans',
            to: 'SMASubscriptionTable',
            fields: ['ProjRevenueTrans.SMASubscriptionId = SMASubscriptionTable.SubscriptionId'],
            badge: 'declared FK',
            note: 'Leads from the fee back to the subscription',
          },
        ],
        optional: true
      }
    ],
    edges: [
      { from: 'agreement', to: 'service-order' },
      { from: 'service-order', to: 'dispatch' },
      { from: 'service-order', to: 'service-bill' }
    ]
  }
]

export const tableDefs: Record<string, TableDef> = {
  CustTable: {
    name: "CustTable",
    description: "Customer master record holding all account-level attributes for AR, pricing, delivery, and credit management.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/common/customer/main/custtable",
    fields: [
      {
        name: "AccountNum",
        type: "String",
        note: "Primary key \u2014 unique customer account identifier used as FK across the entire OTC chain.",
      },
      {
        name: "CustGroup",
        type: "String",
        fkTarget: "CustGroup",
        note: "Customer group that drives posting profiles, payment terms defaults, and trade-agreement group lookups.",
      },
      {
        name: "Currency",
        type: "String",
        fkTarget: "Currency",
        note: "Default transaction currency for invoices and payments issued to this customer.",
      },
      {
        name: "PaymTermId",
        type: "String",
        fkTarget: "PaymTerm",
        note: "Default payment terms (e.g. Net30) inherited by quotations and sales orders.",
      },
      {
        name: "DlvMode",
        type: "String",
        fkTarget: "DlvMode",
        note: "Default mode of delivery (e.g. truck, air) carried onto sales orders.",
      },
      {
        name: "TaxGroup",
        type: "String",
        fkTarget: "TaxGroupHeading",
        note: "Sales tax group assigned to customer, combined with item tax group to determine applicable taxes.",
      },
      {
        name: "CreditMax",
        type: "Real",
        note: "Credit limit in the accounting currency",
      },
    ],
  },

  DirPartyTable: {
    name: "DirPartyTable",
    description: "Global Address Book party master — stores parties (customers, vendors, workers, organizations) used across modules.",
    module: "Global Address Book",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/common/gab/main/dirpartytable",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "PartyNumber",
        type: "String",
        note: "Unique party identifier",
      },
      {
        name: "Name",
        type: "String",
        note: "Primary display name for the party",
      },
      {
        name: "PrimaryAddressLocation",
        type: "Int64",
        fkTarget: "LogisticsLocation.RecId",
        note: "FK to primary address location (LogisticsLocation)",
      },
      {
        name: "PrimaryContactEmail",
        type: "Int64",
        fkTarget: "LogisticsElectronicAddress.RecId",
        note: "Points to the LogisticsElectronicAddress row of the primary email; the address itself is in its Locator field",
      },
      {
        name: "PrimaryContactPhone",
        type: "Int64",
        fkTarget: "LogisticsElectronicAddress.RecId",
        note: "Points to the LogisticsElectronicAddress row of the primary phone; the number itself is in its Locator field",
      },
      {
        name: "InstanceRelationType",
        type: "Int64",
        note: "Internal party type indicator (organization, person, etc.)",
      },
      {
        name: "DataAreaId",
        type: "String",
        note: "Legal entity / partition identifier",
      },
    ],
  },

  LogisticsPostalAddress: {
    name: "LogisticsPostalAddress",
    description: "Postal address records linked into the location framework and party locations; supports international address parts and validity dates.",
    module: "Global Address Book",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/common/gab/main/logisticspostaladdress",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "Address",
        type: "String",
        note: "Full street address / free-text address",
      },
      {
        name: "City",
        type: "String",
        note: "City / locality",
      },
      {
        name: "CountryRegionId",
        type: "String",
        note: "ISO country/region code",
      },
      {
        name: "ZipCode",
        type: "String",
        note: "Postal / ZIP code",
      },
      {
        name: "Location",
        type: "Int64",
        fkTarget: "LogisticsLocation.RecId",
        note: "FK to LogisticsLocation record (location framework)",
      },
      {
        name: "ValidFrom",
        type: "UtcDateTime",
        note: "Address valid-from date",
      },
      {
        name: "ValidTo",
        type: "UtcDateTime",
        note: "Address valid-to date (nullable)",
      },
    ],
  },

  LogisticsElectronicAddress: {
    name: "LogisticsElectronicAddress",
    description: "Electronic contact methods (email, phone, IM, URL) attached to parties/locations; supports role flags and privacy indicators.",
    module: "Global Address Book",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/common/gab/main/logisticselectronicaddress",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "Type",
        type: "Enum",
        note: "Enum: Email, Phone, URL, Fax, etc.",
      },
      {
        name: "Locator",
        type: "String",
        note: "The actual address/number (email addr, phone number, URL)",
      },
      {
        name: "IsPrimary",
        type: "Enum",
        note: "Primary contact flag",
      },
      {
        name: "IsPrivate",
        type: "Enum",
        note: "Privacy flag limiting visibility to the owning party",
      },
      {
        name: "Location",
        type: "Int64",
        fkTarget: "LogisticsLocation.RecId",
        note: "FK to LogisticsLocation if associated with a location",
      },
      {
        name: "ElectronicAddressRoles",
        type: "String",
        note: "Purposes of the address, separated by semicolons",
      },
    ],
  },
  PriceDiscTable: {
    name: "PriceDiscTable",
    description: "Posted (active) trade agreement lines storing approved prices and discounts for customer\u2013item combinations.",
    module: "Sales and Marketing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/group/pricedisctable",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System-generated primary key.",
      },
      {
        name: "relation",
        type: "Enum",
        note: "Kind of agreement: price, line discount, multiline discount or total discount, each for sales or purchase",
      },
      {
        name: "AccountCode",
        type: "Enum",
        note: "Scope of the customer side: Table (specific account), Group (price group), or All customers.",
      },
      {
        name: "AccountRelation",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "FK to CustTable.AccountNum when AccountCode=Table; to CustPriceGroup when AccountCode=Group.",
      },
      {
        name: "ItemCode",
        type: "Enum",
        note: "Scope of the item side: Table (specific item), Group (item price group), or All items.",
      },
      {
        name: "ItemRelation",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "FK to InventTable.ItemId when ItemCode=Table.",
      },
      {
        name: "Amount",
        type: "Real",
        note: "Agreed price (when Relation=PriceSales) or flat discount amount.",
      },
      {
        name: "FromDate",
        type: "Date",
        note: "Validity start date; engine only applies lines where today is within [FromDate, ToDate].",
      },
    ],
  },
  PriceDiscAdmTrans: {
    name: "PriceDiscAdmTrans",
    description: "Draft trade-agreement journal lines staged in a worksheet before posting to PriceDiscTable.",
    module: "Sales and Marketing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/worksheetline/pricediscadmtrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System-generated primary key.",
      },
      {
        name: "JournalNum",
        type: "String",
        fkTarget: "PriceDiscAdmTable.JournalNum",
        note: "Links back to the parent trade-agreement journal header.",
      },
      {
        name: "relation",
        type: "Enum",
        note: "Kind of agreement: price, line discount, multiline discount or total discount, each for sales or purchase",
      },
      {
        name: "AccountCode",
        type: "Enum",
        note: "Customer scope: Table / Group / All.",
      },
      {
        name: "AccountRelation",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Specific customer account when AccountCode=Table.",
      },
      {
        name: "ItemRelation",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Specific item when ItemCode=Table.",
      },
      {
        name: "Amount",
        type: "Real",
        note: "Proposed price or discount amount.",
      },
      {
        name: "Percent1",
        type: "Real",
        note: "Primary discount percentage (used for line/multiline/end discounts).",
      },
    ],
  },
  SalesQuotationTable: {
    name: "SalesQuotationTable",
    description: "Sales quotation header tracking customer proposals through Created \u2192 Sent \u2192 Confirmed/Lost states before converting to a sales order.",
    module: "Sales and Marketing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/worksheetheader/salesquotationtable",
    fields: [
      {
        name: "QuotationId",
        type: "String",
        note: "Primary key \u2014 quotation number assigned from number sequence.",
      },
      {
        name: "CustAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account this quotation is addressed to.",
      },
      {
        name: "QuotationStatus",
        type: "Enum",
        note: "Lifecycle status: Created / Sent / Confirmed / Lost / Cancelled.",
      },
      {
        name: "QuotationExpiryDate",
        type: "Date",
        note: "Date after which the quotation is no longer valid.",
      },
      {
        name: "SalesIdRef",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Sales order created from the confirmed quotation (filled on conversion).",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency",
        note: "Transaction currency for all amounts on this quotation.",
      },
      {
        name: "ProjIdRef",
        type: "String",
        fkTarget: "ProjTable.ProjId",
        note: "EDT ProjId; project reference on a project quotation.",
      },
      {
        name: "ProjInvoiceProjId",
        type: "String",
        fkTarget: "ProjInvoiceTable.ProjInvoiceProjId",
        note: "EDT ProjInvoiceProjId; project billing-contract reference.",
      },
    ],
  },
  SalesQuotationLine: {
    name: "SalesQuotationLine",
    description: "Individual product or service lines within a sales quotation, each carrying quantity, pricing, and inventory dimension data.",
    module: "Sales and Marketing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/worksheetline/salesquotationline",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System record id. The primary key of this table is InventTransId",
      },
      {
        name: "QuotationId",
        type: "String",
        fkTarget: "SalesQuotationTable.QuotationId",
        note: "The quotation the line belongs to. The unique line key is InventTransId",
      },
      {
        name: "LineNum",
        type: "Real",
        note: "Line sequence number within the quotation.",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Product being quoted.",
      },
      {
        name: "InventDimId",
        type: "String",
        fkTarget: "InventDim.inventDimId",
        note: "Inventory dimension combination (site, warehouse, color, size, etc.).",
      },
      {
        name: "SalesQty",
        type: "Real",
        note: "Quoted quantity in the sales unit of measure.",
      },
      {
        name: "SalesPrice",
        type: "Real",
        note: "Unit price proposed; may be derived from PriceDiscTable trade agreement.",
      },
      {
        name: "LineAmount",
        type: "Real",
        note: "Extended line value (SalesQty \u00d7 SalesPrice minus any line discounts).",
      },
    ],
  },
  InventTransPosting: {
    name: "InventTransPosting",
    description: "Inventory-to-ledger bridge; one row per physical or financial inventory posting, linking the InventTrans transaction to the voucher and date it hit the GL.",
    module: "Inventory Management",
    fields: [
      {
        name: "InventTransOrigin",
        type: "Int64",
        fkTarget: "InventTransOrigin.RecId",
        note: "The inventory transaction identity this posting belongs to.",
      },
      {
        name: "InventTransPostingType",
        type: "Enum",
        note: "Physical or Financial \u2014 which ledger posting this row records.",
      },
      {
        name: "IsPosted",
        type: "Enum",
        note: "NoYes flag set once the posting has actually been written.",
      },
      {
        name: "Voucher",
        type: "String",
        note: "Ledger voucher number the inventory movement posted under.",
      },
      {
        name: "TransDate",
        type: "Date",
        note: "Posting date of the inventory transaction.",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Item that moved.",
      },
      {
        name: "LedgerDimension",
        type: "Int64",
        fkTarget: "DimensionAttributeValueCombination.RecId",
        note: "Main account dimension the inventory value posted to.",
      },
    ],
  },
  CustPackingSlipVersion: {
    name: "CustPackingSlipVersion",
    description: "Version record for a posted customer packing slip; captures quantity and volume/weight per delivery version so reprints and corrections show what was shipped when.",
    module: "Accounts Receivable",
    fields: [
      {
        name: "CustPackingSlipJour",
        type: "Int64",
        fkTarget: "CustPackingSlipJour.RecId",
        note: "The packing slip header this version belongs to.",
      },
      {
        name: "InternalPackingSlipId",
        type: "String",
        note: "Internal packing slip identifier for the version.",
      },
      {
        name: "ParmId",
        type: "String",
        note: "Posting parameter set that produced this version.",
      },
      {
        name: "AccountingDate",
        type: "Date",
        note: "Accounting date used by the posting that created the version.",
      },
      {
        name: "Qty",
        type: "Real",
        note: "Quantity covered by this version.",
      },
      {
        name: "VersionDateTime",
        type: "UtcDateTime",
        note: "When this version was created.",
      },
    ],
  },
  CustConfirmSalesLink: {
    name: "CustConfirmSalesLink",
    description: "Links a posted confirmation to its sales order. It is on header level; the lines are in CustConfirmTrans.",
    module: "Accounts Receivable",
    fields: [
      {
        name: "confirmId",
        type: "String",
        fkTarget: "CustConfirmJour.ConfirmId",
        note: "Confirmation document number.",
      },
      {
        name: "confirmDate",
        type: "Date",
        note: "Confirmation date.",
      },
      {
        name: "salesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Sales order the confirmation was posted from.",
      },
      {
        name: "origSalesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Original order id when the confirmation came from a copy or intercompany chain.",
      },
      {
        name: "parmId",
        type: "String",
        note: "Posting parameter set that produced the confirmation.",
      },
      {
        name: "orderAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Ordering customer account.",
      },
    ],
  },

  SalesTable: {
    name: "SalesTable",
    description: "Sales order header governing the full lifecycle of a customer order from creation through invoicing.",
    module: "Sales and Marketing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/worksheetheader/salestable",
    fields: [
      {
        name: "SalesId",
        type: "String",
        note: "Primary key \u2014 sales order number from number sequence.",
      },
      {
        name: "CustAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer who places the order. The delivery address is stored separately",
      },
      {
        name: "InvoiceAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Invoice-to customer account \u2014 may differ from CustAccount in third-party billing scenarios.",
      },
      {
        name: "SalesStatus",
        type: "Enum",
        note: "Order status: open order (value Backorder in code), delivered, invoiced or canceled",
      },
      {
        name: "DocumentStatus",
        type: "Enum",
        note: "Furthest document produced: None / Confirmation / PickingList / PackingSlip / Invoice.",
      },
      {
        name: "QuotationId",
        type: "String",
        fkTarget: "SalesQuotationTable.QuotationId",
        note: "Source quotation if the order was converted from a quote.",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency",
        note: "Transaction currency inherited from the customer or overridden at entry.",
      },
      {
        name: "DeliveryDate",
        type: "Date",
        note: "Requested delivery date; drives ATP/CTP promise date calculations.",
      },
    ],
  },

  SalesLine: {
    name: "SalesLine",
    description: "Individual product or service lines on a sales order, tracking quantities through confirmation, picking, delivery, and invoicing.",
    module: "Sales and Marketing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/worksheetline/salesline",
    fields: [
      {
        name: "SalesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "The sales order the line belongs to",
      },
      {
        name: "LineNum",
        type: "Real",
        note: "Sort order of the line in the order. The unique line key is InventTransId",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Ordered product.",
      },
      {
        name: "InventDimId",
        type: "String",
        fkTarget: "InventDim.inventDimId",
        note: "Inventory dimension combination specifying site, warehouse, batch, serial, etc.",
      },
      {
        name: "SalesQty",
        type: "Real",
        note: "Originally ordered quantity.",
      },
      {
        name: "RemainSalesPhysical",
        type: "Real",
        note: "Quantity not yet physically delivered; decremented as packing slips are posted.",
      },
      {
        name: "SalesPrice",
        type: "Real",
        note: "Unit sales price resolved from trade agreements or manual entry.",
      },
      {
        name: "SalesStatus",
        type: "Enum",
        note: "Line-level status mirroring the order status but tracked per-line.",
      },
    ],
  },
  InventDim: {
    name: "InventDim",
    description: "Lookup/hash table of every unique combination of inventory dimension values (site, warehouse, location, batch, serial, config, color, size).",
    module: "Inventory Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/main/inventdim",
    fields: [
      {
        name: "inventDimId",
        type: "String",
        note: "System-generated hash key identifying the unique combination of dimension values (primary key, camelCase in AOT).",
      },
      {
        name: "InventSiteId",
        type: "String",
        fkTarget: "InventSite.SiteId",
        note: "Site (plant/facility) dimension.",
      },
      {
        name: "InventLocationId",
        type: "String",
        fkTarget: "InventLocation.InventLocationId",
        note: "Warehouse identifier.",
      },
      {
        name: "wMSLocationId",
        type: "String",
        fkTarget: "WMSLocation",
        note: "Bin/aisle location within the warehouse.",
      },
      {
        name: "inventBatchId",
        type: "String",
        note: "Batch number dimension value (camelCase in AOT).",
      },
      {
        name: "inventSerialId",
        type: "String",
        note: "Serial number dimension value (camelCase in AOT).",
      },
      {
        name: "configId",
        type: "String",
        note: "Product configuration dimension value (camelCase in AOT).",
      },
    ],
  },
  InventTable: {
    name: "InventTable",
    description: "Released product (item) master per legal entity. Product-level attributes live on the shared EcoResProduct record; item group and model group are assigned per item via InventItemGroupItem and InventModelGroupItem in this D365FO version.",
    module: "Product Information Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/productinformationmanagement/main/inventtable",
    fields: [
      {
        name: "ItemId",
        type: "String",
        note: "Primary key \u2014 item number used as FK in every transaction table.",
      },
      {
        name: "ItemType",
        type: "Enum",
        note: "Item or service. Older values such as BOM are no longer used",
      },
      {
        name: "Product",
        type: "Int64",
        fkTarget: "EcoResProduct.RecId",
        note: "FK to the shared global product definition (EcoResProduct).",
      },
      {
        name: "ItemBuyerGroupId",
        type: "String",
        fkTarget: "InventBuyerGroup.Group",
        note: "Default buyer group for procurement of this item.",
      },
      {
        name: "ProdGroupId",
        type: "String",
        fkTarget: "ProdGroup.ProdGroupId",
        note: "Default production group for this item.",
      },
      {
        name: "DefaultDimension",
        type: "Int64",
        fkTarget: "DimensionAttributeValueSet.RecId",
        note: "Default financial dimensions for inventory transactions of this item.",
      },
      {
        name: "NameAlias",
        type: "String",
        note: "Short search name used in item lookups across forms.",
      },
    ],
  },
  WHSWorkTable: {
    name: "WHSWorkTable",
    description: "Warehouse work header representing a unit of directed work (e.g. a pick-and-put instruction set) assigned to a warehouse worker.",
    module: "Warehouse Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetheader/whsworktable",
    fields: [
      {
        name: "WorkId",
        type: "String",
        note: "Primary key \u2014 work order ID assigned by WMS wave processing.",
      },
      {
        name: "WorkStatus",
        type: "Enum",
        note: "Open / InProcess / Closed / Cancelled \u2014 drives availability in the mobile device app.",
      },
      {
        name: "ShipmentId",
        type: "String",
        fkTarget: "WHSShipmentTable.ShipmentId",
        note: "Links work to the outbound shipment it fulfils.",
      },
      {
        name: "LoadId",
        type: "String",
        fkTarget: "WHSLoadTable.LoadId",
        note: "Links work to the outbound load/truck for transportation planning.",
      },
      {
        name: "OrderNum",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Originating document number (sales order, purchase order, production order, transfer order) that generated the work.",
      },
      {
        name: "WaveId",
        type: "String",
        note: "Wave that created this work; used for batch processing and reporting.",
      },
    ],
  },
  WHSWorkLine: {
    name: "WHSWorkLine",
    description: "Individual pick or put step within a warehouse work order, specifying item, quantity, and source/destination location.",
    module: "Warehouse Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetline/whsworkline",
    fields: [
      {
        name: "WorkId",
        type: "String",
        fkTarget: "WHSWorkTable.WorkId",
        note: "Parent work header \u2014 part of composite logical key.",
      },
      {
        name: "LineNum",
        type: "Real",
        note: "Sequence within the work order (typically alternates Pick/Put pairs).",
      },
      {
        name: "WorkType",
        type: "Enum",
        note: "What the worker does: pick, put, count, print, adjust and more. Normal order work has at least one pick and one put",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Item to be picked or put.",
      },
      {
        name: "InventDimId",
        type: "String",
        fkTarget: "InventDim.inventDimId",
        note: "Dimension combination (includes location, batch, serial) for this movement.",
      },
      {
        name: "QtyWork",
        type: "Real",
        note: "Quantity to be handled by this work line (pick/put quantity).",
      },
    ],
  },
  WHSShipmentTable: {
    name: "WHSShipmentTable",
    description: "Outbound shipment record grouping one or more sales order lines into a single physical shipment for carrier booking and ASN generation.",
    module: "Warehouse Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetheader/whsshipmenttable",
    fields: [
      {
        name: "ShipmentId",
        type: "String",
        note: "Primary key \u2014 shipment number.",
      },
      {
        name: "LoadId",
        type: "String",
        fkTarget: "WHSLoadTable.LoadId",
        note: "The freight load this shipment is assigned to for transportation management.",
      },
      {
        name: "OrderNum",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Originating order number that generated the shipment.",
      },
      {
        name: "ShipmentStatus",
        type: "Enum",
        note: "Progress of the shipment: open, waved, in process, loaded, shipped or received",
      },
      {
        name: "CarrierCode",
        type: "String",
        note: "Shipping carrier of the shipment",
      },
    ],
  },
  WHSLoadTable: {
    name: "WHSLoadTable",
    description: "Outbound freight load representing a truck/container load that groups multiple shipments for carrier tendering and transportation management.",
    module: "Warehouse Management / Transportation Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetheader/whsloadtable",
    fields: [
      {
        name: "LoadId",
        type: "String",
        note: "Primary key \u2014 load number.",
      },
      {
        name: "LoadStatus",
        type: "Enum",
        note: "Progress of the load: open, posted, waved, in process, loaded, shipped or received",
      },
      {
        name: "ModeCode",
        type: "String",
        note: "Transport mode (truck, air, ocean) for rate/route determination.",
      },
      {
        name: "InventSiteId",
        type: "String",
        fkTarget: "InventSite.SiteId",
        note: "Ship-from site for load planning.",
      },
    ],
  },
  InventTrans: {
    name: "InventTrans",
    description: "Inventory subledger transaction recording every physical and financial movement of inventory (receipts, issues, picks, transfers, count adjustments).",
    module: "Inventory Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/transaction/inventtrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System primary key.",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Item involved in the movement.",
      },
      {
        name: "inventDimId",
        type: "String",
        fkTarget: "InventDim.inventDimId",
        note: "Inventory dimension combination for the transaction (camelCase in AOT).",
      },
      {
        name: "InventTransOrigin",
        type: "Int64",
        fkTarget: "InventTransOrigin.RecId",
        note: "Link to the inventory transaction origin, which carries the transaction type and references the source document.",
      },
      {
        name: "StatusIssue",
        type: "Enum",
        note: "Issue-side status: None / ReservOrdered / ReservPhysical / Picked / Deducted / Sold.",
      },
      {
        name: "StatusReceipt",
        type: "Enum",
        note: "Receipt-side status: None / Ordered / Arrived / Received / Purchased.",
      },
      {
        name: "Qty",
        type: "Real",
        note: "Positive for receipts; negative for issues.",
      },
      {
        name: "CostAmountPhysical",
        type: "Real",
        note: "Physical cost posted when the packing slip is generated (pre-invoice).",
      },
    ],
  },
  CustInvoiceJour: {
    name: "CustInvoiceJour",
    description: "Posted customer invoice journal header for sales-order-based invoices; each row represents a single posted invoice document.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountsreceivable/transaction/custinvoicejour",
    fields: [
      {
        name: "InvoiceId",
        type: "String",
        note: "Invoice number. Not unique alone: also match company and invoice date",
      },
      {
        name: "SalesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Source sales order; links the invoice back to the fulfillment chain.",
      },
      {
        name: "InvoiceAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account to which the invoice is billed.",
      },
      {
        name: "OrderAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer who placed the order. The delivery address is stored separately",
      },
      {
        name: "InvoiceDate",
        type: "Date",
        note: "Posting date used for due date and aging calculations.",
      },
      {
        name: "InvoiceAmount",
        type: "Real",
        note: "Invoice total in the transaction currency. InvoiceAmountMST has the accounting currency",
      },
      {
        name: "SumTax",
        type: "Real",
        note: "Total tax amount \u2014 detail in TaxTrans.",
      },
      {
        name: "LedgerVoucher",
        type: "String",
        note: "Voucher number of the posted general ledger entries.",
      },
    ],
  },

  CustConfirmJour: {
    name: "CustConfirmJour",
    description: "Posted sales order confirmation header; a purely documentary record with no financial (GL) impact, capturing the confirmed prices, quantities, and terms at the point of order acknowledgement.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/transaction/custconfirmjour",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "ConfirmId",
        type: "String",
        note: "Confirmation number. Not guaranteed unique: use it with ConfirmDate or SalesId",
      },
      {
        name: "SalesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Source sales order; links the confirmation back to the order",
      },
      {
        name: "ConfirmDate",
        type: "Date",
        note: "Date on which the confirmation was posted",
      },
      {
        name: "ConfirmAmount",
        type: "Real",
        note: "Total confirmed amount on the document",
      },
      {
        name: "OrderAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account number that placed the order",
      },
      {
        name: "InvoiceAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account to which the eventual invoice will be billed",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency.CurrencyCode",
        note: "Currency code for all monetary amounts on this confirmation",
      },
      {
        name: "DeliveryName",
        type: "String",
        note: "Name of the delivery address for the shipment",
      },
      {
        name: "PurchaseOrder",
        type: "String",
        note: "Customer's purchase order reference number",
      },
    ],
  },

  CustConfirmTrans: {
    name: "CustConfirmTrans",
    description: "Individual line on a posted sales order confirmation; one row per confirmed sales line, holding the confirmed quantity, price, item, and inventory dimensions.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/transaction/custconfirmtrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "ConfirmId",
        type: "String",
        fkTarget: "CustConfirmJour.ConfirmId",
        note: "FK to the parent confirmation header document",
      },
      {
        name: "SalesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Source sales order",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Item number on this confirmed line",
      },
      {
        name: "Qty",
        type: "Real",
        note: "Confirmed quantity in sales units",
      },
      {
        name: "InventQty",
        type: "Real",
        note: "Confirmed quantity in inventory units",
      },
      {
        name: "SalesPrice",
        type: "Real",
        note: "Unit price at the time of confirmation",
      },
      {
        name: "LineAmount",
        type: "Real",
        note: "Net line amount (qty x price minus discounts)",
      },
      {
        name: "InventDimId",
        type: "String",
        fkTarget: "InventDim.inventDimId",
        note: "Inventory dimension combination (site, warehouse, batch, etc.)",
      },
      {
        name: "InventTransId",
        type: "String",
        fkTarget: "InventTransOrigin.InventTransId",
        note: "Inventory transaction ID linking to the underlying inventory movement",
      },
    ],
  },

  CustPackingSlipJour: {
    name: "CustPackingSlipJour",
    description: "Posted delivery note (packing slip) header; created when goods are physically shipped from the warehouse. Unlike confirmations, this document has financial impact — it triggers inventory cost-of-goods-sold postings in the GL.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/transaction/custpackingslipjour",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "PackingSlipId",
        type: "String",
        note: "Packing slip number. Not guaranteed unique: use it with DeliveryDate or SalesId",
      },
      {
        name: "SalesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Source sales order; links the delivery note back to the order",
      },
      {
        name: "DeliveryDate",
        type: "Date",
        note: "Actual date of physical shipment/delivery",
      },
      {
        name: "OrderAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account that placed the order",
      },
      {
        name: "InvoiceAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account to be invoiced",
      },
      {
        name: "LedgerVoucher",
        type: "String",
        note: "GL voucher number for the inventory COGS posting triggered by this shipment",
      },
      {
        name: "DocumentDate",
        type: "Date",
        note: "Document date on the packing slip (may differ from DeliveryDate)",
      },
      {
        name: "DlvMode",
        type: "String",
        fkTarget: "DlvMode.Code",
        note: "Mode of delivery (e.g. truck, air, courier)",
      },
      {
        name: "SourceDocumentHeader",
        type: "Int64",
        note: "FK to the source document header used for accounting framework integration",
      },
    ],
  },

  CustPackingSlipTrans: {
    name: "CustPackingSlipTrans",
    description: "Individual line on a posted delivery note (packing slip); one row per shipped item line, holding the delivered quantity, item, inventory dimensions, and the remaining quantity not yet invoiced.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/transaction/custpackingsliptrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "PackingSlipId",
        type: "String",
        fkTarget: "CustPackingSlipJour.PackingSlipId",
        note: "FK to the parent packing slip header document",
      },
      {
        name: "SalesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Source sales order",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Item number on this shipped line",
      },
      {
        name: "Qty",
        type: "Real",
        note: "Delivered quantity in sales units",
      },
      {
        name: "inventQty",
        type: "Real",
        note: "Delivered quantity in inventory units",
      },
      {
        name: "Remain",
        type: "Real",
        note: "Quantity from this packing slip line not yet invoiced",
      },
      {
        name: "InventDimId",
        type: "String",
        fkTarget: "InventDim.inventDimId",
        note: "Inventory dimension combination (site, warehouse, batch, serial, etc.)",
      },
      {
        name: "InventTransId",
        type: "String",
        fkTarget: "InventTransOrigin.InventTransId",
        note: "Inventory transaction ID linking to the physical inventory issue",
      },
      {
        name: "AmountCur",
        type: "Real",
        note: "Line amount in the transaction currency (used for packing-slip-level valuation)",
      },
    ],
  },
  CustInvoiceTable: {
    name: "CustInvoiceTable",
    description: "Free text invoice header for AR invoices not sourced from a sales order (e.g. recurring charges, service fees). Lines live in CustInvoiceLine. After posting, the header is recorded in CustInvoiceJour.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountsreceivable/worksheetheader/custinvoicetable",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System primary key.",
      },
      {
        name: "InvoiceId",
        type: "String",
        fkTarget: "CustInvoiceJour.InvoiceId",
        note: "User-assigned or sequence-generated invoice number.",
      },
      {
        name: "OrderAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account for the free text invoice (stored in OrderAccount).",
      },
      {
        name: "InvoiceDate",
        type: "Date",
        note: "Posting and AR aging date.",
      },
      {
        name: "Payment",
        type: "String",
        fkTarget: "PaymTerm.PaymTermId",
        note: "Default payment terms for the free text invoice.",
      },
      {
        name: "DueDate",
        type: "Date",
        note: "Calculated payment due date based on PaymTermId.",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency",
        note: "Invoice transaction currency.",
      },
    ],
  },
  CustInvoiceLine: {
    name: "CustInvoiceLine",
    description: "Free text invoice line (draft, pre-posting). Each row is one line on a CustInvoiceTable header, holding the revenue account and amount. After the FTI is posted, line data is recorded in CustInvoiceTrans and the header moves to CustInvoiceJour. FTI lines use a ledger account (LedgerDimension) directly — there is no ItemId.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountsreceivable/worksheetline/custinvoiceline",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System primary key.",
      },
      {
        name: "ParentRecId",
        type: "Int64",
        fkTarget: "CustInvoiceTable.RecId",
        note: "FK to the parent CustInvoiceTable header. Compound display key is (ParentRecId, LineNum).",
      },
      {
        name: "LineNum",
        type: "Real",
        note: "Display sequence number on the invoice.",
      },
      {
        name: "Description",
        type: "String",
        note: "Free-text line description printed on the customer invoice.",
      },
      {
        name: "LedgerDimension",
        type: "Int64",
        fkTarget: "DimensionAttributeValueCombination.RecId",
        note: "Ledger account + financial dimensions combination (DimensionAttributeValueCombination). FTI lines credit a revenue account directly — no ItemId.",
      },
      {
        name: "AmountCur",
        type: "Real",
        note: "Line amount in transaction currency (Quantity × UnitPrice, before tax).",
      },
      {
        name: "Quantity",
        type: "Real",
        note: "Invoiced quantity.",
      },
      {
        name: "UnitPrice",
        type: "Real",
        note: "Unit price for the line.",
      },
      {
        name: "TaxGroup",
        type: "String",
        fkTarget: "TaxGroupHeading",
        note: "Sales tax group; combined with TaxItemGroup to resolve applicable tax codes.",
      },
      {
        name: "TaxItemGroup",
        type: "String",
        fkTarget: "TaxItemGroupHeading.TaxItemGroup",
        note: "Item sales tax group on the line.",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency",
        note: "Transaction currency — inherited from the CustInvoiceTable header.",
      },
      {
        name: "ProjId",
        type: "String",
        fkTarget: "ProjTable.ProjId",
        note: "Optional project reference; populated when the FTI is generated from project invoicing.",
      },
    ],
  },
  CustInvoiceTrans: {
    name: "CustInvoiceTrans",
    description: "Customer invoice line detail table used for both sales-order invoices and free text invoices.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountsreceivable/transaction/custinvoicetrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System primary key.",
      },
      {
        name: "InvoiceId",
        type: "String",
        fkTarget: "CustInvoiceJour.InvoiceId",
        note: "Invoice number; joins to CustInvoiceJour for sales order and free text invoices",
      },
      {
        name: "SalesId",
        type: "String",
        fkTarget: "SalesTable.SalesId",
        note: "Source sales order; null for free text invoices.",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Invoiced item; may be null for free text invoice lines using ledger accounts.",
      },
      {
        name: "Qty",
        type: "Real",
        note: "Invoiced quantity.",
      },
      {
        name: "SalesPrice",
        type: "Real",
        note: "Unit price as invoiced.",
      },
      {
        name: "LineAmount",
        type: "Real",
        note: "Qty \u00d7 SalesPrice minus discounts.",
      },
      {
        name: "TaxGroup",
        type: "String",
        fkTarget: "TaxGroupHeading",
        note: "Sales tax group on the line; combined with item tax group for tax calculation.",
      },
    ],
  },
  CustTrans: {
    name: "CustTrans",
    description: "Customer AR subledger transaction \u2014 one row per financial posting event (invoice, payment, credit note, interest) against a customer account.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountsreceivable/transaction/custtrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System primary key; referenced as FK by CustSettlement.",
      },
      {
        name: "AccountNum",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account this transaction is posted against.",
      },
      {
        name: "Invoice",
        type: "String",
        note: "Invoice number for lookup/matching \u2014 populated on invoice postings and payment references.",
      },
      {
        name: "AmountCur",
        type: "Real",
        note: "Amount in the transaction currency (positive = customer owes, negative = credit).",
      },
      {
        name: "TransDate",
        type: "Date",
        note: "Transaction posting date used for aging and due-date calculation.",
      },
      {
        name: "Voucher",
        type: "String",
        note: "GL voucher number tying this AR entry to the general ledger.",
      },
      {
        name: "TransType",
        type: "Enum",
        note: "Where the transaction came from, for example a sales order, payment, interest, collection letter or general journal",
      },
      {
        name: "Closed",
        type: "Date",
        note: "Date the transaction was fully settled; null when an open balance remains.",
      },
    ],
  },
  TaxTrans: {
    name: "TaxTrans",
    description: "Tax subledger transaction recording per-tax-code amounts for every voucher that has a taxable event (invoices, payments with tax, etc.).",
    module: "Tax",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/tax/transaction/taxtrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System primary key.",
      },
      {
        name: "Voucher",
        type: "String",
        note: "Voucher of the posting; matches LedgerVoucher on the invoice journal",
      },
      {
        name: "TaxCode",
        type: "String",
        fkTarget: "TaxTable.TaxCode",
        note: "Tax code master defining rate, account, and reporting attributes.",
      },
      {
        name: "TaxAmount",
        type: "Real",
        note: "Tax amount in the accounting currency. TaxAmountCur has the transaction currency",
      },
      {
        name: "TaxBaseAmount",
        type: "Real",
        note: "Taxable base amount the tax was calculated on.",
      },
      {
        name: "TransDate",
        type: "Date",
        note: "Transaction date matching the source document posting date.",
      },
      {
        name: "SourceTableId",
        type: "Int",
        note: "SysTableId of the originating table (e.g. CustInvoiceTrans) for traceability.",
      },
      {
        name: "SourceRecId",
        type: "Int64",
        note: "RecId of the originating line record for direct back-reference.",
      },
    ],
  },

  TaxTable: {
    name: "TaxTable",
    description: "Sales tax code setup table. Each row defines one tax code (e.g. 'VAT20') including its calculation method, rate basis, settlement period, and posting account group. Tax codes are the atomic unit of tax calculation; they are collected into sales tax groups (TaxGroupHeading) and item sales tax groups (TaxItemGroupHeading) whose intersection determines which codes actually apply to a transaction.",
    module: "Tax",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/tax/group/taxtable",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "TaxCode",
        type: "String",
        note: "Natural primary key — tax code identifier (e.g. 'VAT20', 'USE_TAX')",
      },
      {
        name: "TaxName",
        type: "String",
        note: "Human-readable description of the tax code",
      },
      {
        name: "TaxAccountGroup",
        type: "String",
        fkTarget: "TaxLedgerAccountGroup.TaxAccountGroup",
        note: "FK to the ledger posting account group that defines which GL accounts receive this tax",
      },
      {
        name: "TaxCurrencyCode",
        type: "String",
        fkTarget: "Currency.CurrencyCode",
        note: "Currency in which tax values are expressed for this code",
      },
      {
        name: "TaxPeriod",
        type: "String",
        fkTarget: "TaxPeriodHead.TaxPeriod",
        note: "FK to the settlement period (TaxPeriodHead) controlling when this tax is settled against the authority",
      },
      {
        name: "TaxCalcMethod",
        type: "Enum",
        note: "Whether the rate is taken on the whole amount or per interval",
      },
      {
        name: "TaxBase",
        type: "Enum",
        note: "Tax base enum: determines whether tax is calculated as a percentage of net amount, gross amount, or a fixed amount per unit",
      },
      {
        name: "TaxRoundOff",
        type: "Real",
        note: "Rounding precision for calculated tax amounts (e.g. 0.01 for cent-level rounding)",
      },
      {
        name: "TaxOnTax",
        type: "String",
        fkTarget: "TaxTable.TaxCode",
        note: "Optional self-referential FK: if set, tax is calculated on top of another tax code (sales tax on sales tax)",
      },
    ],
  },

  TaxGroupHeading: {
    name: "TaxGroupHeading",
    description: "Sales tax group header table. Each row defines a named group (e.g. 'EU-B2B', 'DOMESTIC') that represents a set of applicable tax codes for a customer, vendor, or transaction. Tax codes in both the sales tax group and the item sales tax group (TaxItemGroupHeading) are intersected to determine which codes are actually calculated on a given transaction line.",
    module: "Tax",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/tax/group/taxgroupheading",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "TaxGroup",
        type: "String",
        note: "Natural primary key — sales tax group identifier (e.g. 'EU-B2B', 'DOMESTIC')",
      },
      {
        name: "TaxGroupName",
        type: "String",
        note: "Human-readable description of the tax group",
      },
      {
        name: "TaxGroupSetup",
        type: "Enum",
        note: "Whether the group is built from sales tax codes or from tax jurisdictions",
      },
      {
        name: "TaxGroupRounding",
        type: "Enum",
        note: "Rounding rule enum applied when summing multiple tax codes within this group",
      },
      {
        name: "TaxPrintDetail",
        type: "Enum",
        note: "How tax is printed on documents: per tax code, per tax group, or no detail",
      },
      {
        name: "TaxReverseOnCashDisc",
        type: "Enum",
        note: "Indicates whether tax is reversed when a cash discount is taken (relevant for VAT jurisdictions)",
      },
      {
        name: "EUTrade_W",
        type: "Enum",
        note: "Flags this group as EU intra-community trade for EU sales list reporting purposes",
      },
    ],
  },

  TaxItemGroupHeading: {
    name: "TaxItemGroupHeading",
    description: "Item sales tax group table. Each row defines a named group (e.g. 'FULL', 'REDUCED', 'EXEMPT') that classifies items by their tax treatment. Only tax codes present in both the transaction's sales tax group (TaxGroupHeading) and the item's item sales tax group are calculated — this intersection logic drives conditional tax application (e.g. zero-rating exempt goods for EU customers).",
    module: "Tax",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/tax/group/taxitemgroupheading",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "TaxItemGroup",
        type: "String",
        note: "Natural primary key — item sales tax group identifier (e.g. 'FULL', 'REDUCED', 'EXEMPT')",
      },
      {
        name: "Name",
        type: "String",
        note: "Human-readable description of the item tax group",
      },
      {
        name: "EUSalesListType",
        type: "Enum",
        note: "Classifies EU sales list reporting type for items in this group: 0=None, 1=Item, 2=Service, 3=Investment",
      },
    ],
  },

  CustSettlement: {
    name: "CustSettlement",
    description: "Links an AR invoice transaction to the payment (or other offset) transaction that settles it, recording the settled amount and date.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/dynamics365/finance/cash-bank-management/settlement-overview",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "System primary key.",
      },
      {
        name: "TransRecId",
        type: "Int64",
        fkTarget: "CustTrans.RecId",
        note: "Invoice-side CustTrans record being settled.",
      },
      {
        name: "OffsetRecid",
        type: "Int64",
        fkTarget: "CustTrans.RecId",
        note: "RecId of the offset (payment/credit) CustTrans transaction.",
      },
      {
        name: "SettleAmountCur",
        type: "Real",
        note: "Amount settled in the transaction currency (partial settlements create multiple rows).",
      },
      {
        name: "TransDate",
        type: "Date",
        note: "Date the settlement was applied.",
      },
      {
        name: "TransOpen",
        type: "Int64",
        note: "The CustTransOpen row that was settled",
      },
    ],
  },
  LedgerJournalTable: {
    name: "LedgerJournalTable",
    description: "Journal batch header controlling type, name, approval status, and posting flag for a group of LedgerJournalTrans lines.",
    module: "General Ledger / Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountingfoundation/worksheetheader/ledgerjournaltable",
    fields: [
      {
        name: "JournalNum",
        type: "String",
        note: "Primary key \u2014 journal batch number from number sequence.",
      },
      {
        name: "JournalType",
        type: "Enum",
        note: "Kind of journal, for example daily, customer payment, vendor payment, vendor invoice recording or fixed assets",
      },
      {
        name: "JournalName",
        type: "String",
        fkTarget: "LedgerJournalName",
        note: "Journal name template providing default offset account and approval settings.",
      },
      {
        name: "Posted",
        type: "Enum",
        note: "1 once the batch has been posted to the GL; prevents further edits.",
      },
      {
        name: "NumOfLines",
        type: "Int",
        note: "Number of lines in the journal header.",
      },
    ],
  },
  LedgerJournalTrans: {
    name: "LedgerJournalTrans",
    description: "Individual debit or credit journal line; for customer payment journals each line targets a customer account and vouches to the GL.",
    module: "General Ledger / Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountingfoundation/worksheetline/ledgerjournaltrans",
    fields: [
      {
        name: "JournalNum",
        type: "String",
        fkTarget: "LedgerJournalTable.JournalNum",
        note: "Parent journal batch \u2014 composite logical PK with LineNum.",
      },
      {
        name: "LineNum",
        type: "Real",
        note: "Sequence number within the journal batch.",
      },
      {
        name: "AccountType",
        type: "Enum",
        note: "What the account is: ledger, customer, vendor, project, fixed asset or bank. It decides how LedgerDimension must be read; there is no AccountNum field here",
      },
      {
        name: "LedgerDimension",
        type: "Int64",
        fkTarget: "DimensionAttributeValueCombination.RecId",
        note: "Posting account of the journal line, resolved to a ledger dimension (main account + financial dimensions).",
      },
      {
        name: "AmountCurDebit",
        type: "Real",
        note: "Debit amount in transaction currency.",
      },
      {
        name: "AmountCurCredit",
        type: "Real",
        note: "Credit amount in transaction currency.",
      },
      {
        name: "Voucher",
        type: "String",
        note: "Voucher number shared with the corresponding CustTrans row after posting.",
      },
      {
        name: "TransDate",
        type: "Date",
        note: "Transaction date posted to the general ledger.",
      },
    ],
  },
  BankAccountTable: {
    name: "BankAccountTable",
    description: "Company bank account master defining account numbers, bank group, currency, and routing details for payment disbursement.",
    module: "Cash and Bank Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/bank/main/bankaccounttable",
    fields: [
      {
        name: "AccountID",
        type: "String",
        note: "Bank account identifier (primary key, capital ID in AOT).",
      },
      {
        name: "AccountNum",
        type: "String",
        note: "Actual bank account number at the financial institution.",
      },
      {
        name: "BankGroupId",
        type: "String",
        fkTarget: "BankGroup.BankGroupId",
        note: "Bank group providing routing number, bank name, and GL posting profile.",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency",
        note: "Denominated currency of this bank account.",
      },
      {
        name: "BankAccountStatus",
        type: "Enum",
        note: "Hold status of the bank account (active or on hold).",
      },
      {
        name: "IBAN",
        type: "String",
        note: "International Bank Account Number for the account.",
      },
    ],
  },

  BankAccountTrans: {
    name: "BankAccountTrans",
    description: "Individual bank transaction line — deposits, withdrawals, fees, and corrections posted via payment journals. Each row represents one movement on a bank account and is linked to a GL voucher via the Voucher field.",
    module: "Cash and Bank Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/bank/transaction/bankaccounttrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "AccountId",
        type: "String",
        fkTarget: "BankAccountTable.AccountID",
        note: "FK to the bank account this transaction belongs to",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency.CurrencyCode",
        note: "Denominated currency of the transaction",
      },
      {
        name: "TransDate",
        type: "Date",
        note: "Date of the bank transaction",
      },
      {
        name: "Voucher",
        type: "String",
        note: "Voucher number linking to the GL GeneralJournalEntry",
      },
      {
        name: "AmountCur",
        type: "Real",
        note: "Transaction amount in the original currency",
      },
      {
        name: "AmountMST",
        type: "Real",
        note: "Transaction amount in the accounting (home) currency",
      },
      {
        name: "BankTransType",
        type: "String",
        note: "Bank transaction type (e.g. Cheque, Transfer, Wire)",
      },
      {
        name: "Reconciled",
        type: "Enum",
        note: "Reconciliation status flag (0 = not reconciled, 1 = reconciled)",
      },
      {
        name: "Txt",
        type: "String",
        note: "Free-text description or memo on the transaction",
      },
    ],
  },

  CashDisc: {
    name: "CashDisc",
    description: "Cash discount terms master — defines the percentage discount and payment window (number of days or months) that a customer can claim by paying early. Referenced by CustTrans and VendTrans during invoice settlement.",
    module: "Cash and Bank Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/bank/group/cashdisc",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "CashDiscCode",
        type: "String",
        note: "Primary key — unique code identifying this cash discount schedule",
      },
      {
        name: "Description",
        type: "String",
        note: "Human-readable description of the discount terms",
      },
      {
        name: "DiscMethod",
        type: "Enum",
        note: "How the discount date is counted: net days, current month, quarter, year or week, cash on delivery, or a cut-off date",
      },
      {
        name: "Percent",
        type: "Real",
        note: "Discount percentage offered if paid within the window",
      },
      {
        name: "NumOfDays",
        type: "Int",
        note: "Number of days within which payment must be received to qualify",
      },
      {
        name: "NumOfMonths",
        type: "Int",
        note: "Number of months (alternative to NumOfDays) for the discount window",
      },
      {
        name: "CashDiscCodeNext",
        type: "String",
        fkTarget: "CashDisc.CashDiscCode",
        note: "Optional link to a follow-on discount code for sequential discount tiers",
      },
    ],
  },
  // ── P2P tables ──────────────────────────────
  PurchReqTable: {
    name: "PurchReqTable",
    description: "Purchase requisition header. Tracks the requisition document submitted by an employee requesting goods or services, through workflow approval.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/worksheetheader/purchreqtable",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "PurchReqId", type: "String", note: "Human-readable requisition number (e.g. PR-000123); business key" },
      { name: "PurchReqName", type: "String", note: "Description / title of the requisition" },
      { name: "RequisitionStatus", type: "Enum", note: "Draft, in review, rejected, approved, canceled or closed" },
      { name: "RequisitionPurpose", type: "Enum", note: "Enum: Consumption=0 (generates PO), Replenishment=1 (feeds master plan)" },
      { name: "RequiredDate", type: "Date", note: "Requested delivery date across the requisition" },
      { name: "Originator", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker who created the requisition" },
      { name: "TransDate", type: "Date", note: "Document date (date entered)" },
      { name: "SubmittedDateTime", type: "UtcDateTime", note: "Timestamp when submitted to workflow; read-only" },
    ],
  },

  PurchReqLine: {
    name: "PurchReqLine",
    description: "Purchase requisition line. Each line represents a single item or service requested, with quantity, price, preferred vendor, and financial dimensions.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/worksheetline/purchreqline",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "PurchReqTable", type: "Int64", fkTarget: "PurchReqTable.RecId", note: "FK to the parent purchase requisition header (RecId)." },
      { name: "LineNum", type: "Real", note: "Line number within the requisition." },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Product/item being requested; null if procurement category used" },
      { name: "VendAccount", type: "String", fkTarget: "VendTable.AccountNum", note: "Preferred vendor suggested by requester; not binding" },
      { name: "PurchQty", type: "Real", note: "Requested quantity." },
      { name: "PurchPrice", type: "Real", note: "Unit price requested for the item." },
      { name: "LineAmount", type: "Real", note: "Qty × Price; net line amount before tax" },
      { name: "PurchReqConsolidationStatus", type: "Enum", note: "Enum indicating if line is in a consolidation opportunity for demand aggregation" },
    ],
  },

  VendTable: {
    name: "VendTable",
    description: "Vendor master. Central record for each supplier including payment terms, currency, tax group, and hold status. Keyed by account number within the legal entity.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/vendor/main/vendtable",
    fields: [
      { name: "AccountNum", type: "String", note: "Vendor account number; natural/business primary key" },
      { name: "VendGroup", type: "String", fkTarget: "VendGroup.VendGroup", note: "Vendor group; drives posting profiles and policies" },
      { name: "Currency", type: "String", fkTarget: "Currency.CurrencyCode", note: "Default transaction currency for invoices and payments issued to this vendor." },
      { name: "PaymTermId", type: "String", fkTarget: "PaymTerm.PaymTermId", note: "Default payment terms (e.g. Net30)" },
      { name: "DlvTerm", type: "String", fkTarget: "DlvTerm.Code", note: "Default delivery terms for purchase orders from this vendor." },
      { name: "TaxGroup", type: "String", fkTarget: "TaxGroupHeading.TaxGroup", note: "Sales-tax group applied to vendor transactions" },
      { name: "Blocked", type: "Enum", note: "What is on hold: nothing, invoices, payments, requisitions, purchase orders or everything. Never means it is never put on hold for inactivity" },
      { name: "OneTimeVendor", type: "Enum", note: "Flag for auto-created one-time vendor accounts" },
    ],
  },

  PurchTable: {
    name: "PurchTable",
    description: "Purchase order header. Represents the external order agreement with a vendor, including order/invoice account, currency, payment terms, and overall order status.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/worksheetheader/purchtable",
    fields: [
      { name: "PurchId", type: "String", note: "Purchase order number; natural primary key (e.g. PO-000456)" },
      { name: "OrderAccount", type: "String", fkTarget: "VendTable.AccountNum", note: "Vendor account placing the order from; drives default fields" },
      { name: "InvoiceAccount", type: "String", fkTarget: "VendTable.AccountNum", note: "Vendor account for invoicing (may differ from OrderAccount)" },
      { name: "PurchStatus", type: "Enum", note: "Enum: None=0, Backorder=1, Received=2, Invoiced=3, Canceled=4 (AOT symbols; Backorder is displayed as \"Open order\")" },
      { name: "DocumentStatus", type: "Enum", note: "Highest document posted for the order: none, purchase order, receipts list, packing slip (product receipt) or invoice" },
      { name: "CurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "Transaction currency for the order" },
      { name: "Payment", type: "String", fkTarget: "PaymTerm.PaymTermId", note: "Default payment terms for the purchase order." },
      { name: "DeliveryDate", type: "Date", note: "Requested delivery date on the header" },
    ],
  },

  PurchLine: {
    name: "PurchLine",
    description: "Purchase order line. Each line specifies a product/category, quantity, price, storage dimensions, and financial dimensions for one ordered item on the PO.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/worksheetline/purchline",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "PurchId", type: "String", fkTarget: "PurchTable.PurchId", note: "Links line to purchase order header" },
      { name: "LineNumber", type: "Int64", note: "Line number within the purchase order; EDT TradeLineNumber. VendInvoiceTrans.PurchaseLineLineNumber matches this field" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Product ordered; null if procurement category line" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "Inventory dimension combination (site, warehouse, batch, serial, etc.)" },
      { name: "PurchQty", type: "Real", note: "Ordered quantity in purchase unit of measure" },
      { name: "PurchPrice", type: "Real", note: "Agreed unit price in order currency" },
      { name: "LineAmount", type: "Real", note: "Net line amount (PurchQty × PurchPrice after discounts)" },
      { name: "RemainPurchPhysical", type: "Real", note: "Quantity not yet received; decrements on each product receipt" },
    ],
  },

  VendPackingSlipJour: {
    name: "VendPackingSlipJour",
    description: "Vendor product receipt journal header. Created when a PO product receipt is posted; represents one physical delivery event from the vendor (one packing slip).",
    module: "Procurement and Sourcing / Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/transaction/vendpackingslipjour",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "PurchId", type: "String", fkTarget: "PurchTable.PurchId", note: "Purchase order against which this receipt was posted" },
      { name: "PackingSlipId", type: "String", note: "Vendor's packing slip / delivery note number; required for matching" },
      { name: "DeliveryDate", type: "Date", note: "Actual physical delivery date recorded at receipt" },
      { name: "InvoiceAccount", type: "String", fkTarget: "VendTable.AccountNum", note: "Invoice vendor account (may differ from ordering vendor)" },
    ],
  },

  VendPackingSlipTrans: {
    name: "VendPackingSlipTrans",
    description: "Vendor product receipt lines. Each record represents one PO line quantity received within a specific product receipt (packing slip) posting.",
    module: "Procurement and Sourcing / Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/transaction/vendpackingsliptrans",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "VendPackingSlipJour", type: "Int64", fkTarget: "VendPackingSlipJour.RecId", note: "FK to the receipt journal header; groups lines under one delivery" },
      { name: "LineNum", type: "Real", note: "Line number inside this product receipt, not the PO line number" },
      { name: "PurchaseLineLineNumber", type: "Int64", note: "PO line number; together with OrigPurchid it finds the PurchLine that was received. A field match, not a declared relation" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Product received on this line" },
      { name: "Qty", type: "Real", note: "Physical quantity received in purchase unit of measure" },
      { name: "InventTransId", type: "String", fkTarget: "InventTransOrigin.InventTransId", note: "Links to the inventory transaction that updated on-hand stock" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "Dimension combination for the received stock" },
    ],
  },

  VendInvoiceJour: {
    name: "VendInvoiceJour",
    description: "Posted vendor invoice journal header. Created when a vendor invoice is confirmed and posted; records the invoice amount, accounting date, and voucher that hits the GL and subledger.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/transaction/vendinvoicejour",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "InvoiceId", type: "String", note: "Vendor's invoice number; used for duplicate-invoice detection" },
      { name: "PurchId", type: "String", fkTarget: "PurchTable.PurchId", note: "PO against which the invoice is matched; null for non-PO invoices" },
      { name: "InvoiceDate", type: "Date", note: "Date on the vendor's paper invoice; drives due-date calculation" },
      { name: "InvoiceAmountMST", type: "Real", note: "Invoice total in accounting (MST) currency" },
      { name: "CurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "Invoice transaction currency" },
    ],
  },

  VendInvoiceInfoTable: {
    name: "VendInvoiceInfoTable",
    description: "Pending (unposted) vendor invoice header; the AP equivalent of CustInvoiceTable. Captures the vendor invoice as entered or received before it is posted to the ledger. After posting, header data moves to VendInvoiceJour.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/transactionheader/vendinvoiceinfotable",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "ParmId",
        type: "String",
        note: "Id of the posting session. The header is identified by ParmId and TableRefId together",
      },
      {
        name: "PurchId",
        type: "String",
        fkTarget: "PurchTable.PurchId",
        note: "Purchase order being invoiced; null for non-PO (standalone) vendor invoices",
      },
      {
        name: "OrderAccount",
        type: "String",
        fkTarget: "VendTable.AccountNum",
        note: "Vendor account that submitted the invoice",
      },
      {
        name: "InvoiceAccount",
        type: "String",
        fkTarget: "VendTable.AccountNum",
        note: "Vendor account to be invoiced (may differ from OrderAccount for intercompany)",
      },
      {
        name: "DocumentNum",
        type: "String",
        note: "Vendor's invoice document number; used for duplicate-invoice detection",
      },
      {
        name: "DocumentDate",
        type: "Date",
        note: "Date on the vendor's invoice document",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency.CurrencyCode",
        note: "Currency code for all monetary amounts on this invoice",
      },
      {
        name: "MatchStatus",
        type: "Enum",
        note: "Whether the invoice is still waiting for matching. It does not say if matching passed",
      },
      {
        name: "Approved",
        type: "Enum",
        note: "1 if the invoice has been approved for posting; 0 if pending review",
      },
    ],
  },

  VendInvoiceInfoLine: {
    name: "VendInvoiceInfoLine",
    description: "Individual line on a pending (unposted) vendor invoice; the AP equivalent of CustInvoiceLine. Each row holds one invoiced item or procurement category with quantity, price, and accounting. After posting, line data moves to VendInvoiceTrans.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/transactionline/vendinvoiceinfoline",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "ParmId",
        type: "String",
        fkTarget: "VendInvoiceInfoTable.ParmId",
        note: "Id of the posting session. Join to the header on ParmId and TableRefId together",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Item number on this invoice line; null for procurement-category-only lines",
      },
      {
        name: "ProcurementCategory",
        type: "Int64",
        fkTarget: "EcoResCategory.RecId",
        note: "Procurement category for non-item (expense) invoice lines",
      },
      {
        name: "LineAmount",
        type: "Real",
        note: "Net line amount (qty x price minus discounts) in the invoice currency",
      },
      {
        name: "PurchPrice",
        type: "Real",
        note: "Unit purchase price from the PO or entered manually",
      },
      {
        name: "ReceiveNow",
        type: "Real",
        note: "Quantity being invoiced in purchase units (the 'update now' quantity)",
      },
      {
        name: "InventTransId",
        type: "String",
        fkTarget: "InventTransOrigin.InventTransId",
        note: "Inventory transaction ID linking to the physical receipt for item-based lines",
      },
      {
        name: "PurchLineRecId",
        type: "Int64",
        fkTarget: "PurchLine.RecId",
        note: "FK to the purchase order line being invoiced",
      },
      {
        name: "DefaultDimension",
        type: "Int64",
        fkTarget: "DimensionAttributeValueSet.RecId",
        note: "Default financial dimensions for this invoice line",
      },
    ],
  },

  VendInvoiceTrans: {
    name: "VendInvoiceTrans",
    description: "Posted vendor invoice lines. One record per invoice line; holds the quantity, price, and tax group posted, cross-referenced to the originating PO line.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/transaction/vendinvoicetrans",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "InvoiceId", type: "String", fkTarget: "VendInvoiceJour.InvoiceId", note: "Invoice number. Match the header with PurchID, InvoiceId, InvoiceDate, numberSequenceGroup and InternalInvoiceId together" },
      { name: "PurchID", type: "String", fkTarget: "PurchTable.PurchId", note: "Purchase order number the invoice line originates from (capital ID in AOT). Declared header FK; the PO-line match is the field pair below, not a schema FK." },
      { name: "LineNum", type: "Real", note: "Line number stored as a decimal. For purchase order lines it is copied from the order line number, but join on PurchaseLineLineNumber" },
      { name: "PurchaseLineLineNumber", type: "Int64", note: "EDT TradeLineNumber — the PO line number. Pair with PurchID to match PurchLine.LineNumber; field match, not a declared FK" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Product invoiced on this line" },
      { name: "Qty", type: "Real", note: "Invoiced quantity" },
      { name: "LineAmountMST", type: "Real", note: "Net line amount in accounting currency" },
      { name: "TaxGroup", type: "String", fkTarget: "TaxGroupHeading.TaxGroup", note: "Sales-tax group applied on this invoice line" },
    ],
  },

  VendTrans: {
    name: "VendTrans",
    description: "Vendor accounts-payable subledger transaction. Every posted AP event (invoice, payment, credit note, adjustment) creates a record here. Whether an item is still payable is not stored on this table: the open amount and due date live on VendTransOpen, and this table carries Closed (a settlement date), not an Open flag.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/transaction/vendtrans",
    fields: [
      { name: "RecId", type: "Int64", note: "System record id; VendTransOpen and VendSettlement point to it" },
      { name: "AccountNum", type: "String", fkTarget: "VendTable.AccountNum", note: "Vendor account; the AP subledger account" },
      { name: "Voucher", type: "String", note: "GL voucher number; links this AP transaction to GeneralJournalEntry" },
      { name: "TransDate", type: "Date", note: "Accounting date of the transaction" },
      { name: "AmountMST", type: "Real", note: "Amount in the accounting currency. An invoice is negative (credit), a payment is positive (debit)" },
      { name: "AmountCur", type: "Real", note: "Amount in transaction currency" },
      { name: "CurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "Transaction currency of this entry" },
      { name: "Invoice", type: "String", note: "Vendor invoice number stored for reference and matching" },
      { name: "TransType", type: "Enum", note: "Where the transaction came from, for example a purchase order, vendor invoice, payment or settlement" },
    ],
  },

  VendSettlement: {
    name: "VendSettlement",
    description: "Links two vendor transactions, usually an invoice and a payment or credit note, with the amount that was settled.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/bank/transaction/vendsettlement",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "TransRecId", type: "Int64", fkTarget: "VendTrans.RecId", note: "One side of the settlement: a VendTrans record, invoice or payment" },
      { name: "OffsetRecid", type: "Int64", fkTarget: "VendTrans.RecId", note: "The other side of the settlement: also a VendTrans record" },
      { name: "SettleAmountMST", type: "Real", note: "Amount settled in accounting currency for this link" },
      { name: "SettleAmountCur", type: "Real", note: "Amount settled in transaction currency" },
      { name: "TransDate", type: "Date", note: "Date on which settlement was applied" },
    ],
  },

  VendTransOpen: {
    name: "VendTransOpen",
    description: "Open-item projection of a vendor transaction. One row per VendTrans that is not fully settled, holding the due date and the amount still open. Vendor aging, payment proposals and settlement all read this table.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/transaction/vendtransopen",
    fields: [
      { name: "RefRecId", type: "Int64", fkTarget: "VendTrans.RecId", note: "The VendTrans transaction this open item belongs to (EDT VendTransRefRecId)" },
      { name: "DueDate", type: "Date", note: "Payment due date derived from the vendor terms; aging and payment proposals run off this date" },
      { name: "AmountCur", type: "Real", note: "Amount still open in the transaction currency" },
      { name: "AmountMST", type: "Real", note: "Amount still open in the accounting currency" },
    ],
  },

  PurchTableHistory: {
    name: "PurchTableHistory",
    description: "Versioned snapshot of a purchase order header. Written when purchase order change management is enabled: each confirmed amendment becomes a dated row (ValidFrom/ValidTo) against the same PurchId rather than overwriting the live header.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/transaction/purchtablehistory",
    fields: [
      { name: "PurchId", type: "String", fkTarget: "PurchTable.PurchId", note: "Purchase order number the history row belongs to (EDT PurchIdBase)" },
      { name: "PurchStatus", type: "Enum", note: "Enum PurchStatus as at this version: None=0, Backorder=1, Received=2, Invoiced=3, Canceled=4" },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of the version's validity window" },
      { name: "ValidTo", type: "UtcDateTime", note: "End of the version's validity window; the open-ended row is the current version" },
    ],
  },

  PurchLineHistory: {
    name: "PurchLineHistory",
    description: "Older versions of a purchase order line. The unique key is InventTransId with ValidFrom and ValidTo.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/transaction/purchlinehistory",
    fields: [
      { name: "PurchId", type: "String", note: "Purchase order number (EDT PurchIdBase)" },
      { name: "LineNumber", type: "Int64", note: "PO line number; EDT TradeLineNumber, same domain as PurchLine.LineNumber" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item on the line at this version" },
      { name: "PurchQty", type: "Real", note: "Ordered quantity at this version" },
      { name: "PurchPrice", type: "Real", note: "Unit price at this version" },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of the version's validity window" },
      { name: "ValidTo", type: "UtcDateTime", note: "End of the version's validity window" },
    ],
  },

  PurchReqTableHistory: {
    name: "PurchReqTableHistory",
    description: "Versioned snapshot of a purchase requisition header, written when requisition change management is enabled so each submitted/approved revision is retained.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/transactionheader/purchreqtablehistory",
    fields: [
      { name: "PurchReqId", type: "String", note: "Requisition number (EDT PurchReqId)" },
      { name: "PurchReqTable", type: "Int64", fkTarget: "PurchReqTable.RecId", note: "RecId of the live requisition header this version belongs to (EDT RefRecId)" },
      { name: "Status", type: "Enum", note: "Requisition status at this version; enum PurchReqRequisitionStatus" },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of the version's validity window" },
      { name: "ValidTo", type: "UtcDateTime", note: "End of the version's validity window" },
    ],
  },

  VendItemMatchingPolicy: {
    name: "VendItemMatchingPolicy",
    description: "Vendor/item invoice-matching policy exception. Overrides the invoice-matching policy from Accounts payable parameters for a specific vendor and item combination.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/main/venditemmatchingpolicy",
    fields: [
      { name: "VendAccount", type: "String", fkTarget: "VendTable.AccountNum", note: "Vendor the exception applies to" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item the exception applies to" },
      { name: "MatchingPolicy", type: "Enum", note: "Enum PurchMatchingPolicyOption: no matching, two-way (PO/invoice), or three-way (PO/receipt/invoice)" },
    ],
  },

  VendInvoiceMatching: {
    name: "VendInvoiceMatching",
    description: "Invoice-matching header for a pending vendor invoice. Holds the expected PO totals and document-level tolerances the invoice is compared against during matching.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/transaction/vendinvoicematching",
    fields: [
      { name: "ParmId", type: "String", note: "Posting session key linking the match to its VendInvoiceInfoTable header" },
      { name: "TableRefId", type: "String", note: "Table reference id scoping the match (EDT TradeLineRefId)" },
      { name: "TotalPriceTolerancePercentage", type: "Real", note: "Allowed percentage variance on the matched total before the variance is flagged" },
      { name: "ExpectedBalance", type: "Real", note: "Expected invoice balance derived from the matched PO/receipt lines" },
    ],
  },

  VendParameters: {
    name: "VendParameters",
    description: "Accounts payable module parameters (one row per legal entity). Carries the default invoice-matching policy, whether matching is enabled, and the document-level price tolerance.",
    module: "Accounts Payable",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/accountspayable/parameter/vendparameters",
    fields: [
      { name: "MatchingPolicy", type: "Enum", note: "Default enum PurchMatchingPolicyOption for the legal entity; vendor/item exceptions in VendItemMatchingPolicy override it" },
      { name: "UseInvoiceMatching", type: "Enum", note: "Enum UnknownNoYes — whether invoice matching is enabled at all" },
      { name: "PolicyViolationAction", type: "Enum", note: "Enum InvoicePolicyViolationStatus — whether a matching-policy violation warns or blocks posting" },
      { name: "TotalPriceTolerancePercentage", type: "Real", note: "Default allowed percentage variance on the invoice total" },
    ],
  },

  CustTransOpen: {
    name: "CustTransOpen",
    description: "Open-item projection of a customer transaction. One row per CustTrans that is not fully settled, holding the due date, the amount still open and the cash-discount / collection state. Overdue AR is read from here, not from CustTrans.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountsreceivable/transaction/custtransopen",
    fields: [
      {
        name: "RefRecId",
        type: "Int64",
        fkTarget: "CustTrans.RecId",
        note: "The CustTrans transaction this open item belongs to.",
      },
      {
        name: "AccountNum",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer account, denormalised from the referenced CustTrans.",
      },
      {
        name: "DueDate",
        type: "Date",
        note: "Payment due date derived from the payment terms; aging and collection letters run off this date.",
      },
      {
        name: "AmountCur",
        type: "Real",
        note: "Amount still open on the transaction in the transaction currency.",
      },
      {
        name: "CashDiscDate",
        type: "Date",
        note: "Last date the cash discount can still be taken.",
      },
      {
        name: "CollectionLetter",
        type: "Enum",
        note: "Yes or no flag. The step in the letter sequence is CollectionLetterCode",
      },
    ],
  },

  SpecTrans: {
    name: "SpecTrans",
    description: "Polymorphic settlement/selection record. It links a journal line or payment proposal line to the transaction it marks for settlement, using a table-id + record-id pair on each side. Never read SpecRecId on its own — it only identifies a row together with SpecTableId and the company.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/bank/worksheetline/spectrans",
    fields: [
      {
        name: "SpecRecId",
        type: "Int64",
        note: "Record that does the marking, such as the payment journal line. Read it together with SpecTableId",
      },
      {
        name: "SpecTableId",
        type: "Int",
        note: "Table of the record that does the marking",
      },
      {
        name: "SpecCompany",
        type: "String",
        note: "Company of the record that does the marking",
      },
      {
        name: "RefRecId",
        type: "Int64",
        note: "Open transaction that is marked for settlement (CustTransOpen or VendTransOpen). Read it together with RefTableId",
      },
      {
        name: "RefTableId",
        type: "Int",
        note: "Table of the marked open transaction",
      },
      {
        name: "RefCompany",
        type: "String",
        note: "Company of the marked open transaction",
      },
      {
        name: "Balance01",
        type: "Real",
        note: "Open balance carried on the marked transaction at selection time.",
      },
    ],
  },

  SalesAgreementHeader: {
    name: "SalesAgreementHeader",
    description: "Sales-specific extension of the generic AgreementHeader. A sales agreement is an AgreementHeader row with the sales classification; this table carries the customer and the agreement number that the generic header does not.",
    module: "Sales",
    // No docsUrl: the CDM TOC lists a SalesAgreementHeader table page but it 404s (checked
    // 2026-11-16). Only SalesAgreementHeaderDefault / ...History exist, which are different
    // tables. Left unlinked rather than pointing at the wrong page.
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Shares the AgreementHeader RecId — the agreement identity is the generic header's key.",
      },
      {
        name: "CustAccount",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer the agreement is signed with.",
      },
      {
        name: "CustomerDataAreaId",
        type: "String",
        note: "Company of the customer; together with CustAccount it points to CustTable",
      },
      {
        name: "SalesNumberSequence",
        type: "String",
        note: "Sales agreement number shown to the user.",
      },
      {
        name: "SellingLegalEntity",
        type: "Int64",
        fkTarget: "CompanyInfo.RecId",
        note: "Legal entity that sells under the agreement.",
      },
    ],
  },

  CustInterestJour: {
    name: "CustInterestJour",
    description: "Posted interest note against an overdue customer balance. Created by the interest calculation run; the interest code in CustInterest supplies the rate and the posting profile.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountsreceivable/transaction/custinterestjour",
    fields: [
      {
        name: "AccountNum",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer the interest is charged to.",
      },
      {
        name: "InterestNote",
        type: "String",
        note: "Interest note identifier printed on the note sent to the customer.",
      },
      {
        name: "Fee",
        type: "Real",
        note: "Interest amount charged for the period.",
      },
      {
        name: "DueDate",
        type: "Date",
        note: "Due date of the transaction the interest was calculated on.",
      },
      {
        name: "PaymTermId",
        type: "String",
        fkTarget: "PaymTerm.PaymTermId",
        note: "Payment terms the due date was derived from.",
      },
      {
        name: "Status",
        type: "Enum",
        note: "Created, posted or canceled. Printing is a separate field",
      },
    ],
  },

  CustCollectionLetterJour: {
    name: "CustCollectionLetterJour",
    description: "Posted collection letter for a customer with overdue items. One row per customer per letter code in a collection letter run; the sequence of letter codes is what makes it a dunning ladder.",
    module: "Accounts Receivable",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/accountsreceivable/transaction/custcollectionletterjour",
    fields: [
      {
        name: "AccountNum",
        type: "String",
        fkTarget: "CustTable.AccountNum",
        note: "Customer the letter is sent to.",
      },
      {
        name: "CollectionLetterCode",
        type: "Enum",
        note: "Which step of the collection letter sequence this letter is; the sequence is configured per customer posting profile.",
      },
      {
        name: "CollectionLetterNum",
        type: "String",
        note: "Letter number from the number sequence, printed on the letter.",
      },
      {
        name: "CollectionLetterDate",
        type: "Date",
        note: "Date the letter was posted/printed.",
      },
      {
        name: "DueDate",
        type: "Date",
        note: "Due date of the overdue items the letter covers.",
      },
      {
        name: "Fee",
        type: "Real",
        note: "Fee charged for sending the letter, if the code defines one.",
      },
      {
        name: "Status",
        type: "Enum",
        note: "Created, posted or canceled. Printing is a separate field",
      },
    ],
  },

  ReturnReasonCode: {
    name: "ReturnReasonCode",
    description: "Reason a customer returns goods. ReasonCodeGroupId groups the reasons for reporting.",
    module: "Sales",
    // No docsUrl: Microsoft Learn's Common Data Model TOC lists a ReturnReasonCode table page,
    // but the URL 404s (checked 2026-11-16). Only the adjacent ReturnReasonCodeGroup table is
    // published, and that is a different table - linking it would misdescribe this one.
    fields: [
      {
        name: "ReasonCodeId",
        type: "String",
        note: "Reason code identifier referenced by SalesTable.ReturnReasonCodeId on a return order.",
      },
      {
        name: "ReasonCodeGroupId",
        type: "String",
        note: "Group the reason code belongs to, used to bucket return reasons in reporting.",
      },
      {
        name: "Description",
        type: "String",
        note: "User-facing description of the return reason.",
      },
    ],
  },

  InventTransOrigin: {
    name: "InventTransOrigin",
    description: "Identity record for an inventory transaction id. Every InventTrans row for the same business transaction (receipt, issue, settlement) shares one InventTransOrigin; document lines such as WHSWorkLine and CustPackingSlipTrans point at it by InventTransId rather than at InventTrans directly.",
    module: "Inventory",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/transaction/inventtransorigin",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key; InventTrans.InventTransOrigin references this.",
      },
      {
        name: "InventTransId",
        type: "String",
        note: "Inventory transaction id shared by all InventTrans rows of the same business transaction. Document lines carry this id.",
      },
      {
        name: "ItemId",
        type: "String",
        fkTarget: "InventTable.ItemId",
        note: "Item the transaction is for.",
      },
      {
        name: "ItemInventDimId",
        type: "String",
        fkTarget: "InventDim.inventDimId",
        note: "Inventory dimension combination of the transaction.",
      },
      {
        name: "ReferenceCategory",
        type: "Enum",
        note: "Which kind of source document created the transaction (sales order, purchase order, transfer, ...).",
      },
      {
        name: "ReferenceId",
        type: "String",
        note: "Source document number — the sales id, purchase id or transfer id the transaction came from.",
      },
    ],
  },

  WMSPickingRoute: {
    name: "WMSPickingRoute",
    description: "Picking route header in warehouse management — a grouped set of picking work released to the warehouse floor for one shipment or wave.",
    module: "Inventory",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetheader/wmspickingroute",
    fields: [
      {
        name: "pickingRouteID",
        type: "String",
        note: "Picking route identifier.",
      },
      {
        name: "shipmentId",
        type: "String",
        fkTarget: "WMSShipment.shipmentId",
        note: "Shipment the route picks for.",
      },
      {
        name: "transRefId",
        type: "String",
        note: "Source document number the picking is fulfilling (sales id or transfer id).",
      },
      {
        name: "transType",
        type: "Enum",
        note: "Type of the source transaction — sales order, transfer issue, and so on.",
      },
      {
        name: "expeditionStatus",
        type: "Enum",
        note: "Progress of picking: registered, activated, started, picked, staged, loaded, complete or canceled",
      },
      {
        name: "DlvDate",
        type: "Date",
        note: "Requested delivery date for the route.",
      },
    ],
  },

  GeneralJournalEntry: {
    name: "GeneralJournalEntry",
    description: "Posted GL voucher header table. Every financial posting (AP invoice, AR payment, journal entry, etc.) creates exactly one row here. It replaced the legacy AX 2009 LedgerTrans table, together with GeneralJournalAccountEntry for the debit/credit lines; there is no Voucher field on this table — the voucher number lives on SubledgerVoucher and on the subledger bridge table.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/ledger/transactionheader/generaljournalentry",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "AccountingDate",
        type: "Date",
        note: "Date on which the entry is recognised in the GL",
      },
      {
        name: "JournalNumber",
        type: "String",
        note: "Subledger journal number (internal posting reference)",
      },
      {
        name: "JournalCategory",
        type: "Enum",
        note: "Enum classifying the journal type (daily, payment, etc.)",
      },
      {
        name: "PostingLayer",
        type: "Enum",
        note: "Enum: Current=0, Operations=1, Tax=2; separates reporting layers",
      },
      {
        name: "Ledger",
        type: "Int64",
        fkTarget: "Ledger.RecId",
        note: "FK to the Ledger table identifying which ledger this entry posts to",
      },
      {
        name: "SubledgerVoucher",
        type: "String",
        note: "Voucher number originating from the subledger posting (e.g. AP invoice voucher)",
      },
      {
        name: "DocumentNumber",
        type: "String",
        note: "External document reference number from the source document",
      },
      {
        name: "DocumentDate",
        type: "Date",
        note: "Date on the source document (may differ from AccountingDate)",
      },
      {
        name: "FiscalCalendarPeriod",
        type: "Int64",
        fkTarget: "FiscalCalendarPeriod.RecId",
        note: "FK to the fiscal calendar period in which this entry is posted",
      },
    ],
  },

  GeneralJournalAccountEntry: {
    name: "GeneralJournalAccountEntry",
    description: "Individual debit or credit line on a posted GL voucher. Each GeneralJournalEntry header has one or more GeneralJournalAccountEntry rows holding the account, amount, posting type, and currency details.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/ledger/transactionline/generaljournalaccountentry",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "GeneralJournalEntry",
        type: "Int64",
        fkTarget: "GeneralJournalEntry.RecId",
        note: "FK to the voucher header this line belongs to",
      },
      {
        name: "LedgerDimension",
        type: "Int64",
        fkTarget: "DimensionAttributeValueCombination.RecId",
        note: "FK to the resolved account + financial dimensions combination",
      },
      {
        name: "AccountingCurrencyAmount",
        type: "Real",
        note: "Amount in the accounting (home) currency of the ledger",
      },
      {
        name: "TransactionCurrencyAmount",
        type: "Real",
        note: "Amount in the original transaction currency",
      },
      {
        name: "ReportingCurrencyAmount",
        type: "Real",
        note: "Amount in the reporting currency of the ledger",
      },
      {
        name: "PostingType",
        type: "Enum",
        note: "What the line is for, such as customer balance, vendor balance, tax, bank or ledger journal",
      },
      {
        name: "IsCredit",
        type: "Enum",
        note: "1 if this line is a credit entry; 0 if a debit entry",
      },
      {
        name: "TransactionCurrencyCode",
        type: "String",
        fkTarget: "Currency.CurrencyCode",
        note: "ISO 4217 currency code of the transaction currency",
      },
      {
        name: "MainAccount",
        type: "Int64",
        fkTarget: "MainAccount.RecId",
        note: "FK to the MainAccount record (denormalised from LedgerDimension for quick lookup)",
      },
    ],
  },

  DimensionAttributeValueCombination: {
    name: "DimensionAttributeValueCombination",
    description: "Stores one resolved set of financial dimension values (e.g. MainAccount=1001, Department=10, CostCenter=CC01). Many transaction tables store a LedgerDimension field (Int64) that is an FK to this table's RecId, which is how financial dimensions are attached to ledger entries.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/financialdimensions/main/dimensionattributevaluecombination",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key; referenced by LedgerDimension FK fields across the system",
      },
      {
        name: "DisplayValue",
        type: "String",
        note: "Concatenated display string of all dimension values (e.g. '1001-DEPT10-CC01')",
      },
      {
        name: "AccountStructure",
        type: "Int64",
        fkTarget: "DimensionHierarchy.RecId",
        note: "FK to the account structure (DimensionHierarchy) defining which dimensions apply",
      },
      {
        name: "LedgerDimensionType",
        type: "Enum",
        note: "Kind of combination: full account, default account, budget, budget control or budget planning",
      },
      {
        name: "DataAreaForCreation",
        type: "String",
         note: "Legal entity identifier in which this dimension combination was first created",
      },
    ],
  },

  DimensionHierarchy: {
    name: "DimensionHierarchy",
    description: "Account structure (dimension hierarchy) definition — specifies the main account and financial dimension segments allowed for a ledger, including their ordering, wildcard rules, and whether a segment is required. Used as the account structure FK in DimensionAttributeValueCombination. Each ledger chart of accounts has one or more active account structures.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/en-us/dynamics365/finance/general-ledger/configure-account-structures",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key; referenced by DimensionAttributeValueCombination.AccountStructure" },
      { name: "Name", type: "String", note: "Display name of the account structure (e.g. 'Balance sheet', 'P&L')" },
      { name: "StructureType", type: "Enum", note: "What the hierarchy is for: 0 = account structure, 1 = account rule (advanced rule); higher values serve other uses" },
      { name: "IsDraft", type: "Enum", note: "True while the hierarchy is a draft; active hierarchies have IsDraft = No." },
      { name: "Description", type: "String", note: "Optional description of the hierarchy" },
    ],
  },

  // ── RTR tables ──────────────────────────────
  MainAccount: {
    name: "MainAccount",
    description: "Individual general ledger account within a chart of accounts. Defines account type, posting behavior, FX revaluation settings, and closing options.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/financialdimensions/main/mainaccount",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "MainAccountId", type: "String", note: "Natural key — account number (unique within a chart of accounts)" },
      { name: "Name", type: "String", note: "Display name of the account" },
      { name: "Type", type: "Enum", note: "Profit and loss, revenue, expense, balance sheet, asset, liability, equity, total or reporting" },
      { name: "LedgerChartOfAccounts", type: "Int64", fkTarget: "LedgerChartOfAccounts.RecId", note: "The chart of accounts this account belongs to" },
      { name: "ExchangeAdjustmentRateType", type: "Int64", note: "Exchange rate type used for foreign-currency revaluation" },
      { name: "FinancialReportingExchangeRateType", type: "Int64", note: "Exchange rate type used for financial-reporting currency translation" },
    ],
  },

  LedgerChartOfAccounts: {
    name: "LedgerChartOfAccounts",
    description: "Chart of accounts header. A named, shared collection of main accounts that can be assigned to one or more legal-entity ledgers.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/ledger/main/ledgerchartofaccounts",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "Name", type: "String", note: "Chart-of-accounts identifier / display name (displayName: 'Chart of accounts')" },
      { name: "Description", type: "String", note: "Human-readable description" },
      { name: "MainAccountFormatMask", type: "String", note: "Account-number display format mask (e.g., '######')" },
    ],
  },

  CompanyInfo: {
    name: "CompanyInfo",
    description: "A legal entity (company). Company settings such as the VAT number are here; name and address come from DirPartyTable, which this table extends. Its DataArea field is the company id on all company data.",
    module: "Organization Administration",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/ledger/main/companyinfo",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "DataArea",
        type: "String",
        note: "Primary identifier (company account / DataAreaId) for this legal entity",
      },
      {
        name: "Name",
        type: "String",
        note: "Name of the legal entity; stored on DirPartyTable, which CompanyInfo extends",
      },
      {
        name: "NameAlias",
        type: "String",
        note: "Short name; stored on DirPartyTable",
      },
      {
        name: "PartyNumber",
        type: "String",
        note: "Global address book party number for this legal entity",
      },
      {
        name: "VATNum",
        type: "String",
        note: "VAT registration number for this legal entity",
      },
      {
        name: "LanguageId",
        type: "String",
        note: "Default language code for the company (e.g. 'en-us')",
      },
      {
        name: "PrimaryAddressLocation",
        type: "Int64",
        fkTarget: "LogisticsLocation.RecId",
        note: "FK to the primary postal address record",
      },
      {
        name: "BranchId",
        type: "String",
        note: "Business segment / branch identifier for reporting",
      },
      {
        name: "OrgId",
        type: "String",
        note: "Organization ID used in inter-company scenarios",
      },
    ],
  },

  OMOperatingUnit: {
    name: "OMOperatingUnit",
    description: "A part of the organization, such as a department, cost center, value stream or business unit. OMOperatingUnitType says which. Financial dimensions often take their values from it.",
    module: "Organization Administration",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/common/gab/main/omoperatingunit",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "OMOperatingUnitNumber",
        type: "String",
        note: "User-visible code for this operating unit (appears in dimension value lookups)",
      },
      {
        name: "Name",
        type: "String",
        note: "Name of the unit; stored on DirPartyTable, which the unit extends",
      },
      {
        name: "OMOperatingUnitType",
        type: "Enum",
        note: "Department = 1, cost center = 2, value stream = 3, business unit = 4",
      },
      {
        name: "PartyNumber",
        type: "String",
        note: "Global address book party number for this org unit",
      },
      {
        name: "NameAlias",
        type: "String",
        note: "Short name; stored on DirPartyTable",
      },
      {
        name: "PrimaryAddressLocation",
        type: "Int64",
        fkTarget: "LogisticsLocation.RecId",
        note: "FK to the primary postal address for this unit",
      },
      {
        name: "HcmWorker",
        type: "Int64",
        fkTarget: "HcmWorker.RecId",
        note: "FK to the manager (HCM Worker) responsible for this operating unit",
      },
    ],
  },

  Ledger: {
    name: "Ledger",
    description: "The ledger of a legal entity: chart of accounts, currencies and fiscal calendar. An entity has one primary ledger; parallel ledgers are extra rows (LedgerRole).",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/ledger/main/ledger",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "ChartOfAccounts", type: "Int64", fkTarget: "LedgerChartOfAccounts.RecId", note: "Chart of accounts used by this legal entity (displayName: 'Chart of accounts')" },
      { name: "FiscalCalendar", type: "Int64", fkTarget: "FiscalCalendar.RecId", note: "Fiscal calendar governing the ledger periods" },
      { name: "DefaultExchangeRateType", type: "Int64", fkTarget: "ExchangeRateType.RecId", note: "Default exchange rate type for transaction currency conversion (displayName: 'Default exchange rate type')" },
      { name: "AccountingCurrency", type: "String", fkTarget: "Currency.CurrencyCode", note: "ISO 4217 code for the accounting (home/functional) currency" },
      { name: "ReportingCurrency", type: "String", fkTarget: "Currency.CurrencyCode", note: "ISO 4217 code for the optional second reporting currency" },
      { name: "Description", type: "String", note: "Ledger description" },
    ],
  },

  FiscalCalendar: {
    name: "FiscalCalendar",
    description: "Fiscal calendar definition. Container for one or more fiscal years, each subdivided into periods. Shared across legal entities and also used for fixed-asset books and budget cycles.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/ledger/reference/fiscalcalendar",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "CalendarId", type: "String", note: "Natural key — unique calendar identifier (e.g., 'Fiscal_2024')" },
      { name: "Description", type: "String", note: "Human-readable description of the calendar" },
    ],
  },

  FiscalCalendarPeriod: {
    name: "FiscalCalendarPeriod",
    description: "Individual accounting period within a fiscal year. Defines start/end dates, period type (operating vs. closing), and month/quarter metadata.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/ledger/reference/fiscalcalendarperiod",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "Name", type: "String", note: "Period name (e.g., 'Jan 2024')" },
      { name: "ShortName", type: "String", note: "Abbreviated period label" },
      { name: "StartDate", type: "Date", note: "First day of the period" },
      { name: "EndDate", type: "Date", note: "Last day of the period" },
      { name: "Type", type: "Enum", note: "Opening = 0, operating = 1, closing = 2" },
      { name: "FiscalCalendar", type: "Int64", fkTarget: "FiscalCalendar.RecId", note: "Parent fiscal calendar" },
      { name: "FiscalCalendarYear", type: "Int64", fkTarget: "FiscalCalendarYear.RecId", note: "Parent fiscal year record" },
      { name: "Month", type: "Enum", note: "Month as an enum that starts at 0: January is 0 in a calendar year" },
      { name: "Quarter", type: "Enum", note: "Quarter as an enum that starts at 0: the first quarter is 0" },
    ],
  },

  LedgerAllocationRule: {
    name: "LedgerAllocationRule",
    description: "Allocation rule for automatically distributing ledger balances or fixed amounts to destination accounts. Supports four methods: Basis (proportional to a ledger balance), Fixed Percentage, Fixed Weight, and Equally.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/ledger/main/ledgerallocationrule",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "RuleId", type: "String", note: "Id of the allocation rule" },
      { name: "AllocationDescription", type: "String", note: "Description of the allocation rule." },
      { name: "AllocationMethod", type: "Enum", note: "Basis = 1, fixed percentage = 2, fixed weight = 3, equally = 4" },
      { name: "DataSource", type: "Enum", note: "Source of amounts to allocate: 0=Ledger balance, 1=Fixed value" },
      { name: "AllocationActive", type: "Enum", note: "Whether the allocation rule is active." },
    ],
  },

  SubledgerVoucherGeneralJournalEntry: {
    name: "SubledgerVoucherGeneralJournalEntry",
    description: "Bridge table linking a subledger-module voucher (e.g., AP invoice, AR payment, bank transaction) to its corresponding GeneralJournalEntry in the GL. Provides traceability from subledger to posted ledger.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/ledger/transaction/subledgervouchergeneraljournalentry",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "GeneralJournalEntry", type: "Int64", fkTarget: "GeneralJournalEntry.RecId", note: "The GL general journal entry header this voucher maps to" },
      { name: "Voucher", type: "String", note: "Subledger voucher number (from AP/AR/Bank/etc.)" },
      { name: "VoucherDataAreaId", type: "String", note: "Legal entity (DataAreaId) of the originating subledger voucher" },
      { name: "AccountingDate", type: "Date", note: "Accounting date of the subledger voucher" },
    ],
  },

  ExchangeRate: {
    name: "ExchangeRate",
    description: "Currency exchange rate record. Stores a rate value for a currency pair (from/to) effective from a specific date. The rate is indirectly associated with an ExchangeRateType via the ExchangeRateCurrencyPair parent.",
    module: "System / Currency",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/common/currency/reference/exchangerate",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "ExchangeRate", type: "Real", note: "The exchange rate value (e.g., units of 'to' currency per unit of 'from' currency)" },
      { name: "ExchangeRateCurrencyPair", type: "Int64", fkTarget: "ExchangeRateCurrencyPair.RecId", note: "Currency pair this rate applies to; ExchangeRateCurrencyPair in turn FK→ExchangeRateType" },
      { name: "ValidFrom", type: "Date", note: "Effective start date of the rate (displayName: 'Start date')" },
      { name: "ValidTo", type: "Date", note: "Calculated end date (set to the ValidFrom of the next rate minus 1 day)" },
    ],
  },

  ExchangeRateType: {
    name: "ExchangeRateType",
    description: "Exchange rate type definition (e.g., Default, Average, Spot, Budget). Each type groups a set of ExchangeRateCurrencyPair/ExchangeRate records for a specific financial purpose (transaction entry, revaluation, reporting translation).",
    module: "System / Currency",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/common/currency/group/exchangeratetype",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "Name", type: "String", note: "System identifier for the rate type (e.g., 'Default', 'Average')" },
      { name: "Description", type: "String", note: "Display label for the rate type (CDM displayName: 'Name')" },
      { name: "CalendarId", type: "String", note: "Optional work calendar used for weighted-average rate calculation" },
    ],
  },

  Currency: {
    name: "Currency",
    description: "Currency master — one row per ISO 4217 currency code supported in the system. Defines the symbol, decimal precision, and rounding unit for amounts displayed and stored in that currency. Referenced by transaction tables via CurrencyCode.",
    module: "System / Currency",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/common/currency/group/currency",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "CurrencyCode", type: "String", note: "Natural primary key — ISO 4217 code (e.g. 'USD', 'EUR', 'GBP')" },
      { name: "Txt", type: "String", note: "Full name of the currency (e.g. 'US dollar')" },
      { name: "Symbol", type: "String", note: "Currency symbol (e.g. '$', '€', '£')" },
      { name: "RoundingPrecision", type: "Real", note: "General rounding unit for amounts in this currency (e.g. 0.01 for cents)" },
      { name: "RoundOffSales", type: "Real", note: "Rounding unit for sales order amounts" },
      { name: "RoundOffTypeSales", type: "Enum", note: "Rounding method that goes with RoundOffSales" },
      { name: "RoundOffPurch", type: "Real", note: "Rounding unit for purchase order amounts" },
      { name: "RoundOffTypePurch", type: "Enum", note: "Rounding method that goes with RoundOffPurch" },
      { name: "RoundOffPrice", type: "Real", note: "Rounding unit for unit prices" },
      { name: "RoundOffTypePrice", type: "Enum", note: "Rounding method that goes with RoundOffPrice" },
    ],
  },

  LedgerClosingSheet: {
    name: "LedgerClosingSheet",
    description: "Period closing worksheet header. Groups the closing accounts and entries used during period-end close for a specific fiscal period. Lines (LedgerClosingTable) reference individual main accounts.",
    module: "General Ledger",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/finance/ledger/worksheetheader/ledgerclosingsheet",
    fields: [
      { name: "RecId", type: "Int64", note: "Primary key (surrogate)" },
      { name: "Sheet", type: "String", note: "Natural key — closing sheet identifier" },
      { name: "Name", type: "String", note: "Human-readable closing sheet name" },
      { name: "FiscalCalendarPeriod", type: "Int64", fkTarget: "FiscalCalendarPeriod.RecId", note: "The fiscal period being closed" },
      { name: "FromDate", type: "Date", note: "Start of the closing period (displayName: 'From')" },
      { name: "ToDate", type: "Date", note: "End of the closing period (displayName: 'To')" },
      { name: "PostDate", type: "Date", note: "Date used to post closing entries (displayName: 'Post')" },
      { name: "Voucher", type: "String", note: "Voucher number of the posted closing transaction" },
      { name: "SumResult", type: "Real", note: "Computed P&L net result for the sheet (displayName: 'Result')" },
    ],
  },

  LedgerFiscalCalendarPeriod: {
    name: "LedgerFiscalCalendarPeriod",
    description: "Ledger-specific period status record associating a fiscal calendar period with a ledger.",
    module: "General Ledger",
    fields: [
      { name: "FiscalCalendarPeriod", type: "Int64", fkTarget: "FiscalCalendarPeriod.RecId", note: "EDT FiscalCalendarPeriodRecId; fiscal period for this ledger." },
      { name: "Ledger", type: "Int64", fkTarget: "Ledger.RecId", note: "EDT LedgerRecId; legal-entity ledger whose period status this record stores." },
      { name: "Status", type: "Enum", note: "Enum FiscalPeriodStatus; status for this ledger and fiscal period." },
    ],
  },

  // ── INV tables ──────────────────────────────
  EcoResProduct: {
    name: "EcoResProduct",
    description: "Global shared product definition (not yet released to a legal entity). Holds the product number, type (Item/Service), and top-level attributes that are shared across all companies. Released per-company records link back to this table via InventTable.Product.",
    module: "Product Information Management – shared (cross-company)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/productinformationmanagement/main/ecoresproduct",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK; system-generated" },
      { name: "DisplayProductNumber", type: "String", note: "Human-readable product number shown in UI" },
      { name: "ProductType", type: "Enum", note: "1 = Item, 2 = Service" },
      { name: "SearchName", type: "String", note: "Alternate search/alias name; nullable" },
      { name: "ServiceType", type: "Enum", note: "Kind of service: not specified or warranty" },
      { name: "InstanceRelationType", type: "Int64", note: "Polymorphic type discriminator (EcoResDistinctProduct vs EcoResProductMaster); nullable" },
      { name: "PdsCWProduct", type: "Enum", note: "Catch-weight product flag; nullable" },
    ],
  },

  EcoResCategory: {
    name: "EcoResCategory",
    description: "Individual category node within a named hierarchy (e.g. Procurement or Sales). Products are assigned to categories via EcoResProductCategory; the tree structure uses ParentCategory and NestedSetLeft/Right.",
    module: "Product Information Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/productinformationmanagement/main/ecorescategory",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "CategoryHierarchy",
        type: "Int64",
        fkTarget: "EcoResCategoryHierarchy.RecId",
        note: "FK to the parent hierarchy this category belongs to",
      },
      {
        name: "Name",
        type: "String",
        note: "Display name of the category node",
      },
      {
        name: "Code",
        type: "String",
        note: "Commodity code (e.g. Intrastat/HS code)",
      },
      {
        name: "ParentCategory",
        type: "Int64",
        fkTarget: "EcoResCategory.RecId",
        note: "Recursive FK to parent category; null for root nodes",
      },
      {
        name: "IsActive",
        type: "Enum",
        note: "Active flag; inactive categories blocked from selection",
      },
      {
        name: "Level",
        type: "Int64",
        note: "Depth level in hierarchy tree (0 = root)",
      },
      {
        name: "NestedSetLeft",
        type: "Int64",
        note: "Nested-set model left boundary for efficient subtree queries",
      },
    ],
  },

  EcoResCategoryHierarchy: {
    name: "EcoResCategoryHierarchy",
    description: "Named category hierarchy (e.g. 'Procurement categories', 'Sales categories'). Multiple hierarchies can coexist; each contains its own tree of EcoResCategory nodes.",
    module: "Product Information Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/productinformationmanagement/main/ecorescategoryhierarchy",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "Name",
        type: "String",
        note: "Display name of the hierarchy (e.g. 'Procurement categories')",
      },
      {
        name: "HierarchyModifier",
        type: "Enum",
        note: "Whether the hierarchy holds categories or components",
      },
    ],
  },

  InventItemGroup: {
    name: "InventItemGroup",
    description: "Item group in one company. It drives the inventory posting accounts. Items are linked to it through InventItemGroupItem; InventTable has no item group field.",
    module: "Inventory",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/group/inventitemgroup",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "ItemGroupId",
        type: "String",
        note: "Group code; items get it through InventItemGroupItem",
      },
      {
        name: "Name",
        type: "String",
        note: "Description of the item group",
      },
      {
        name: "TaxItemGroupIdSales",
        type: "String",
        fkTarget: "TaxItemGroupHeading.TaxItemGroup",
        note: "Default sales tax item group for items in this group",
      },
      {
        name: "TaxItemGroupIdPurch",
        type: "String",
        fkTarget: "TaxItemGroupHeading.TaxItemGroup",
        note: "Default purchase tax item group for items in this group",
      },
      {
        name: "DataAreaId",
        type: "String",
        note: "Legal entity; InventItemGroup is per-company",
      },
    ],
  },

  InventItemGroupItem: {
    name: "InventItemGroupItem",
    description: "Assigns an item group to an item, one row per item and company. It has declared links to InventItemGroup and InventTable.",
    module: "Inventory Management – group assignment (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/main/inventitemgroupitem",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "ItemId", type: "String", note: "EDT ItemId; the released product in this legal entity" },
      { name: "ItemDataAreaId", type: "String", note: "EDT DataAreaId; legal entity of the item (qualifier on the InventTable relation)" },
      { name: "ItemGroupId", type: "String", note: "EDT ItemGroupId; FK → InventItemGroup.ItemGroupId" },
      { name: "ItemGroupDataAreaId", type: "String", note: "EDT DataAreaId; legal entity of the item group (qualifier on the InventItemGroup relation)" },
    ],
  },

  InventTableModule: {
    name: "InventTableModule",
    description: "Default unit, price and discount settings of a released product, one row each for inventory (0), purchase (1) and sales (2).",
    module: "Product Information Management / Inventory Management – per legal entity",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/productinformationmanagement/main/inventtablemodule",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "ItemId", type: "String", note: "FK → InventTable.ItemId; released product in this legal entity" },
      { name: "ModuleType", type: "Enum", note: "0 = inventory, 1 = purchase, 2 = sales" },
      { name: "UnitId", type: "String", note: "Default unit of measure for the module; FK → UnitOfMeasure" },
      { name: "PriceUnit", type: "Real", note: "Quantity basis for the module price (e.g. price per 100 units)" },
      { name: "Price", type: "Real", note: "Module list/cost price per PriceUnit" },
      { name: "LineDisc", type: "String", note: "Line discount group of the item, not a percentage" },
      { name: "DataAreaId", type: "String", note: "Legal-entity partition; FK → CompanyInfo" },
    ],
  },

  InventModelGroup: {
    name: "InventModelGroup",
    description: "Defines the inventory costing model and physical/financial posting policy for items that belong to the group. Controls whether FIFO, LIFO, Weighted Average, Standard Cost, or Moving Average is used, and whether physical transactions update the ledger.",
    module: "Inventory Management – group (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/group/inventmodelgroup",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "ModelGroupId", type: "String", note: "User-defined group code (e.g. 'FIFO', 'STD')" },
      { name: "Name", type: "String", note: "Descriptive name" },
      { name: "InventModel", type: "Enum", note: "Costing method: FIFO 0, LIFO 1, LIFO date 2, weighted average 3, weighted average date 4, standard cost 5, moving average 6" },
      { name: "PostOnhandPhysical", type: "Enum", note: "Post physical on-hand updates to the ledger." },
      { name: "PostOnhandFinancial", type: "Enum", note: "Post financial (invoice) updates to the ledger." },
      { name: "NegativePhysical", type: "Enum", note: "Allow negative physical inventory for items in this group." },
      { name: "StandardCost", type: "Enum", note: "Yes or no: receipts keep a fixed price. The costing method is InventModel" },
    ],
  },

  InventModelGroupItem: {
    name: "InventModelGroupItem",
    description: "Item-to-item-model-group assignment, one row per item per legal entity — the table that carries the costing method an item actually resolves to. AOT declares FKs to both InventModelGroup and InventTable, qualified by company.",
    module: "Inventory Management – group assignment (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/main/inventmodelgroupitem",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "ItemId", type: "String", note: "EDT ItemId; the released product in this legal entity" },
      { name: "ItemDataAreaId", type: "String", note: "EDT DataAreaId; legal entity of the item (qualifier on the InventTable relation)" },
      { name: "ModelGroupId", type: "String", note: "EDT InventModelGroupId; FK → InventModelGroup.ModelGroupId" },
      { name: "ModelGroupDataAreaId", type: "String", note: "EDT DataAreaId; legal entity of the model group (qualifier on the InventModelGroup relation)" },
    ],
  },

  InventSum: {
    name: "InventSum",
    description: "Aggregated on-hand inventory quantities for each unique combination of ItemId and InventDimId. Updated in real time by inventory transactions. Non-WMS on-hand source of truth; WMS-enabled warehouses supplement this with WHSInventReserve.",
    module: "Inventory Management – transaction (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/transaction/inventsum",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "ItemId", type: "String", note: "FK → InventTable.ItemId" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "FK → InventDim; dimension combination (site/warehouse/location/batch etc.)" },
      { name: "PhysicalInvent", type: "Real", note: "Total physically on hand (received minus issued)" },
      { name: "PostedQty", type: "Real", note: "Financially posted on-hand quantity" },
      { name: "ReservPhysical", type: "Real", note: "Physically reserved quantity" },
      { name: "ReservOrdered", type: "Real", note: "Ordered-reserved quantity (future receipt reservation)" },
      { name: "AvailPhysical", type: "Real", note: "Available physical = PhysicalInvent − ReservPhysical; read-only calculated" },
      { name: "OnOrder", type: "Real", note: "Quantity on open inbound orders" },
    ],
  },

  WHSInventReserve: {
    name: "WHSInventReserve",
    description: "WMS-level on-hand and reservation record. For WMS-enabled warehouses, one row exists per hierarchy level per dimension combination, enabling the WMS reservation algorithm to evaluate availability at each level (site → warehouse → status → location → license plate).",
    module: "Warehouse Management – transaction (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/transaction/whsinventreserve",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "ItemId", type: "String", note: "FK → InventTable" },
      { name: "InventDimId", type: "String", note: "FK → InventDim; dimension combination at this hierarchy level" },
      { name: "ReservPhysical", type: "Real", note: "Physically reserved quantity at this level" },
      { name: "ReservOrdered", type: "Real", note: "Ordered-reserved quantity at this level" },
      { name: "AvailPhysical", type: "Real", note: "Available physical at this level" },
      { name: "AvailOrdered", type: "Real", note: "Available ordered at this level" },
      { name: "CWReservPhysical", type: "Real", note: "Catch-weight physically reserved; nullable" },
      { name: "CWReservOrdered", type: "Real", note: "Catch-weight ordered reserved; nullable" },
    ],
  },

  WHSReservationHierarchy: {
    name: "WHSReservationHierarchy",
    description: "Defines a named reservation hierarchy that specifies which inventory dimensions are controlled at which level, and which are delegated to WMS work. Shared (cross-company) table. Assigned to items via WHSReservationHierarchyItem. WHSReservationHierarchyElement rows define each dimension level.",
    module: "Warehouse Management – group (shared / cross-company)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/group/whsreservationhierarchy",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "Name", type: "String", note: "Unique hierarchy name (e.g. 'Default', 'Batch-above-loc')" },
      { name: "Description", type: "String", note: "Human-readable description; nullable" },
    ],
  },

  InventTransferTable: {
    name: "InventTransferTable",
    description: "Transfer order header representing a planned or in-transit movement of goods between two warehouses or sites within the same legal entity. Controls dates, from/to locations, and overall status lifecycle (Created → Shipped → Received).",
    module: "Inventory Management – worksheet header (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetheader/inventtransfertable",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "TransferId", type: "String", note: "Transfer order number; natural key" },
      { name: "InventLocationIdFrom", type: "String", note: "From warehouse; FK → InventLocation" },
      { name: "InventLocationIdTo", type: "String", note: "To warehouse; FK → InventLocation" },
      { name: "ShipDate", type: "Date", note: "Planned shipment date" },
      { name: "ReceiveDate", type: "Date", note: "Planned receipt date" },
      { name: "TransferStatus", type: "Enum", note: "Created = 0, shipped = 1, received = 2" },
    ],
  },

  InventTransferLine: {
    name: "InventTransferLine",
    description: "One item on a transfer order, with separate quantities for shipping and receiving. InventDimId holds the dimensions the goods leave from.",
    module: "Inventory Management – worksheet line (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetline/inventtransferline",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "TransferId", type: "String", fkTarget: "InventTransferTable.TransferId", note: "FK → InventTransferTable.TransferId" },
      { name: "LineNum", type: "Real", note: "Line sequence number" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "FK → InventTable.ItemId" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "FK → InventDim; source (from) dimension combination" },
      { name: "QtyTransfer", type: "Real", note: "Quantity to transfer." },
      { name: "QtyShipped", type: "Real", note: "Quantity physically shipped" },
      { name: "QtyReceived", type: "Real", note: "Quantity received at destination" },
    ],
  },

  InventJournalTable: {
    name: "InventJournalTable",
    description: "Inventory journal header for non-WMS inventory adjustments: Movement, Counting, Profit/Loss, BOM, Transfer, and Tag counting journal types. One row per journal batch. Lines stored in InventJournalTrans. Posted journals create InventTrans records.",
    module: "Inventory Management – worksheet header (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetheader/inventjournaltable",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "JournalId", type: "String", note: "Journal number; natural key" },
      { name: "JournalType", type: "Enum", note: "Movement 0, profit and loss 1, transfer 2, BOM 3, counting 4, project 5, tag counting 6" },
      { name: "JournalNameId", type: "String", note: "FK → InventJournalName; determines GL setup" },
      { name: "Posted", type: "Enum", note: "1 = Journal has been posted" },
      { name: "Description", type: "String", note: "Free-text description; nullable" },
      { name: "DataAreaId", type: "String", note: "Legal-entity partition" },
    ],
  },

  InventJournalTrans: {
    name: "InventJournalTrans",
    description: "Inventory journal transaction lines. One row per item/dimension/date combination within a journal. For counting journals the CountedQty vs. on-hand difference is posted as an adjustment. Creates InventTrans on posting.",
    module: "Inventory Management – worksheet line (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetline/inventjournaltrans",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "JournalId", type: "String", note: "FK → InventJournalTable.JournalId" },
      { name: "LineNum", type: "Real", note: "Line sequence number" },
      { name: "TransDate", type: "Date", note: "Transaction date" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "FK → InventTable.ItemId" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "FK → InventDim" },
      { name: "Qty", type: "Real", note: "Adjustment quantity (positive = in, negative = out)" },
      { name: "Counted", type: "Real", note: "Counted quantity for counting journal lines (expected vs counted difference is posted)." },
      { name: "CostAmount", type: "Real", note: "Cost value of the adjustment" },
      { name: "Voucher", type: "String", note: "GL voucher number (populated on post)" },
    ],
  },

  InventSettlement: {
    name: "InventSettlement",
    description: "One cost adjustment on one inventory transaction, written by inventory close, recalculation or posting. SettleType says whether the row is for a receipt or an issue. Rows with the same SettleTransId were settled together; it is a number, not a link to a transaction.",
    module: "Cost Management / Inventory Management – transaction line (per legal entity)",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/transactionline/inventsettlement",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "Voucher", type: "String", note: "GL voucher from the inventory close adjustment posting" },
      { name: "TransRecId", type: "Int64", note: "The inventory transaction this row adjusts, receipt or issue (see SettleType)" },
      { name: "Cancelled", type: "Enum", note: "Indicates the settlement record was cancelled." },
    ],
  },

  // ── HR tables ──────────────────────────────
  // ── HR tables ──────────────────────────────
  HcmPosition: {
    name: "HcmPosition",
    description: "Individual position instance — one funded slot in the organization structure. Carries only the position identifier; the worker link is not a column on this table, it is the HcmPositionWorkerAssignment record, and hierarchy relationships are HcmPositionHierarchy rows.",
    module: "Human Resources",
    fields: [
      { name: "PositionId", type: "String", note: "Natural key, user-defined position ID." },
    ],
  },

  HcmPositionHierarchy: {
    name: "HcmPositionHierarchy",
    description: "Parent-child reporting relationship between two positions for a given hierarchy type (Line, Matrix, and so on). Date-effective: ValidFrom/ValidTo bound the relationship, and one position can appear in several hierarchies at once.",
    module: "Human Resources",
    fields: [
      { name: "Position", type: "Int64", fkTarget: "HcmPosition.RecId", note: "The child (reporting) position." },
      { name: "ParentPosition", type: "Int64", fkTarget: "HcmPosition.RecId", note: "The parent ('reports to') position." },
      { name: "PositionHierarchyType", type: "Int64", fkTarget: "HcmPositionHierarchyType.RecId", note: "Identifies which hierarchy this edge belongs to." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Effective start of the reporting relationship." },
      { name: "ValidTo", type: "UtcDateTime", note: "Effective end; open-ended while the relationship is current." },
    ],
  },

  HcmWorker: {
    name: "HcmWorker",
    description: "Shared worker record for both employees and contractors. Identified by PersonnelNumber. Links to DirPerson for all personal/contact data stored in the Global Address Book. The employee-vs-contractor distinction is not a column on this table — it is modelled by the child tables HcmEmploymentEmployee and HcmEmploymentContractor, both linked through HcmEmployment.",
    module: "Human Resources",
    fields: [
      { name: "PersonnelNumber", type: "String", note: "Natural key for the worker across the system" },
      { name: "Person", type: "Int64", note: "FK → DirPerson.RecId; links to the GAB party record for personal data" },
    ],
  },

  DirPerson: {
    name: "DirPerson",
    description: "A person in the global address book. Personal fields such as initials are here; name and language are stored on DirPartyTable, which this table extends.",
    module: "Global Address Book (Common)",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/common/gab/main/dirperson",
    fields: [
      { name: "RecId", type: "Int64", note: "PK; surrogate key referenced by HcmWorker.Person" },
      { name: "Name", type: "String", note: "Display name; stored on DirPartyTable, which DirPerson extends" },
      { name: "NameAlias", type: "String", note: "Short name; stored on DirPartyTable" },
      { name: "Initials", type: "String", note: "Initials of the person; nullable" },
      { name: "LanguageId", type: "String", note: "Preferred language; stored on DirPartyTable" },
      { name: "NameSequence", type: "Int64", fkTarget: "DirNameSequence.RecId", note: "Points to the rule that orders the name parts (First Last vs Last, First)" },
      { name: "InstanceRelationType", type: "Int64", note: "Tells which kind of party the record is; stored on DirPartyTable" },
    ],
  },

  HcmEmployment: {
    name: "HcmEmployment",
    description: "Employment period for a worker in one legal entity. Worker-to-legal-entity is this table, not a column on HcmWorker. EmploymentType distinguishes the employment relationship; the employee/contractor split is carried by the HcmEmploymentEmployee and HcmEmploymentContractor subtypes.",
    module: "Human Resources",
    fields: [
      { name: "DefaultDimension", type: "Int64", fkTarget: "DimensionAttributeValueSet.RecId", note: "Default financial dimension set for the employment." },
      { name: "EmploymentId", type: "String", note: "Natural key of the employment record." },
      { name: "EmploymentType", type: "Enum", note: "Employment relationship type (employee, contractor, and so on)." },
      { name: "LegalEntity", type: "Int64", fkTarget: "CompanyInfo.RecId", note: "The employing legal entity." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of the employment period." },
      { name: "ValidTo", type: "UtcDateTime", note: "End of the employment period; open while the worker is employed." },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "The employed worker." },
    ],
  },

  HcmPositionWorkerAssignment: {
    name: "HcmPositionWorkerAssignment",
    description: "Bridge record that assigns a worker to a position for a validity period. This is the only real path between HcmPosition and HcmWorker — HcmPosition itself has no declared relation to the worker.",
    module: "Human Resources",
    fields: [
      { name: "Position", type: "Int64", fkTarget: "HcmPosition.RecId", note: "The position being filled." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of the assignment." },
      { name: "ValidTo", type: "UtcDateTime", note: "End of the assignment; open while the worker holds the position." },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "The worker assigned to the position." },
    ],
  },

  HcmEmploymentEmployee: {
    name: "HcmEmploymentEmployee",
    description: "Employee subtype of HcmEmployment. One row per employment period held by an employee; carries the employee-only payroll, pay-scale and probation fields that a contractor employment has no use for.",
    module: "Human Resources",
    fields: [
      { name: "EmployeeSavingAmount", type: "Real", note: "Employee-side savings amount for the employment." },
      { name: "EmployerSavingAmount", type: "Real", note: "Employer-side savings amount for the employment." },
      { name: "Employment", type: "Int64", fkTarget: "HcmEmployment.RecId", note: "The employment period this employee record extends." },
      { name: "IncomeTaxCategory", type: "Int64", note: "Income tax category used for payroll." },
      { name: "IncomeTaxCode", type: "Int64", note: "Income tax code used for payroll." },
      { name: "MunicipalCountyCountryRegion", type: "String", note: "Municipal county country/region for local tax." },
      { name: "MunicipalCountyCounty", type: "String", note: "Municipal county for local tax." },
      { name: "MunicipalCountyState", type: "String", note: "Municipal county state for local tax." },
      { name: "PayrollCurrency", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency used for this employment's payroll." },
      { name: "PayrollSalaryScaleDate", type: "Date", note: "Salary scale date driving pay-scale lookup." },
      { name: "PayrollSalarySeniorityDate", type: "Date", note: "Seniority date driving pay-scale lookup." },
      { name: "PayrollSalaryType", type: "Enum", note: "Salary type; enum HcmSalaryType." },
      { name: "PensionEnrollment", type: "UtcDateTime", note: "Pension enrollment date and time." },
      { name: "PensionStart", type: "UtcDateTime", note: "Pension start date and time." },
      { name: "ProbationEndDate", type: "UtcDateTime", note: "End of the probation period." },
      { name: "RelocationReimbursement", type: "Real", note: "Relocation reimbursement amount for the employee." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of this employee record's validity." },
      { name: "ValidTo", type: "UtcDateTime", note: "End of this employee record's validity." },
    ],
  },

  HcmEmploymentContractor: {
    name: "HcmEmploymentContractor",
    description: "Contractor subtype of HcmEmployment. One row per employment period held by a contractor; ties the employment to the purchase order and vendor that supplied the contractor.",
    module: "Human Resources",
    fields: [
      { name: "Employment", type: "Int64", fkTarget: "HcmEmployment.RecId", note: "The employment period this contractor record extends." },
      { name: "PurchID", type: "String", note: "Purchase order covering the contractor engagement." },
      { name: "PurchReqTable", type: "Int64", fkTarget: "PurchReqTable.RecId", note: "Purchase requisition record behind the engagement." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of this contractor record's validity." },
      { name: "ValidTo", type: "UtcDateTime", note: "End of this contractor record's validity." },
      { name: "VendorDataAreaID", type: "String", note: "Legal entity that holds the vendor record." },
      { name: "VendorID", type: "String", note: "Vendor account that supplied the contractor." },
    ],
  },

  HcmOnboardProcessHeader: {
    name: "HcmOnboardProcessHeader",
    description: "Header of one onboarding process instance — the business-process header plus the worker and employment being onboarded. Onboarding tasks hang off this header; there is no separate checklist table.",
    module: "Human Resources",
    fields: [
      { name: "Employment", type: "Int64", fkTarget: "HcmEmployment.RecId", note: "The employment period being onboarded." },
      { name: "OnboardedEmployee", type: "Int64", fkTarget: "HcmWorker.RecId", note: "The worker being onboarded." },
      { name: "ProcessHeader", type: "Int64", note: "The business-process header this onboarding instance runs on." },
    ],
  },

  HcmOnboardProcessTask: {
    name: "HcmOnboardProcessTask",
    description: "One task inside a running onboarding process, optionally assigned to a position. Task configuration lives here and in HcmOnboardLibraryTask / HcmOnboardTemplateTask, not in a generic checklist table.",
    module: "Human Resources",
    fields: [
      { name: "AssignedPosition", type: "Int64", fkTarget: "HcmPosition.RecId", note: "Position the task is assigned to, when the assignment type is position." },
      { name: "AssignmentType", type: "Enum", note: "How the task is assigned (position, worker group, manager, and so on)." },
      { name: "Task", type: "Int64", note: "The business-process task this process task executes." },
    ],
  },

  HcmOnboardLibraryTask: {
    name: "HcmOnboardLibraryTask",
    description: "Onboarding task drawn from the business-process task library, with its optional position assignment. Library entries are the reusable task definitions that onboarding templates and running processes select from.",
    module: "Human Resources",
    fields: [
      { name: "AssignedPosition", type: "Int64", fkTarget: "HcmPosition.RecId", note: "Position the task is assigned to, when the assignment type is position." },
      { name: "AssignmentType", type: "Enum", note: "How the task is assigned (position, worker group, manager, and so on)." },
      { name: "LibraryTask", type: "Int64", note: "The library task this record configures." },
    ],
  },

  HcmOnboardTemplateTask: {
    name: "HcmOnboardTemplateTask",
    description: "Onboarding task placed in a process template, with its optional position assignment. Template tasks are copied into a running process when the template is applied to a worker.",
    module: "Human Resources",
    fields: [
      { name: "AssignedPosition", type: "Int64", fkTarget: "HcmPosition.RecId", note: "Position the task is assigned to, when the assignment type is position." },
      { name: "AssignmentType", type: "Enum", note: "How the task is assigned (position, worker group, manager, and so on)." },
      { name: "TemplateTask", type: "Int64", note: "The business-process template task this row configures." },
    ],
  },

  HcmOnboardTemplateAgentTasks: {
    name: "HcmOnboardTemplateAgentTasks",
    description: "Per-template configuration of the onboarding agent tasks — which onboarding steps are enabled for a business-process template, and under what task name and identifier.",
    module: "Human Resources",
    fields: [
      { name: "Description", type: "String", note: "Description of the configured agent task." },
      { name: "IsEnabled", type: "Enum", note: "Whether the agent task is enabled for the template." },
      { name: "Name", type: "Enum", note: "Which onboarding step the agent task represents; enum BusinessProcessEmployeeOnboardingStep." },
      { name: "TaskId", type: "Guid", note: "Identifier shared with the business-process task." },
      { name: "TaskName", type: "String", note: "Display name of the task." },
      { name: "TemplateHeader", type: "Int64", note: "The business-process template header these tasks belong to." },
    ],
  },

  HRMCompFixedPlanTable: {
    name: "HRMCompFixedPlanTable",
    description: "Fixed compensation plan: the pay structure, hire rule, tolerance and reference-point control for a fixed plan. This is the business table — the HcmComp*Staging tables are dual-write staging and carry no business meaning.",
    module: "Human Resources",
    fields: [
      { name: "ControlPoint", type: "String", note: "Reference point used as the plan's control point." },
      { name: "CurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency for the plan's amounts." },
      { name: "Description", type: "String", note: "Plan description." },
      { name: "EnableRecommendation", type: "Enum", note: "Whether guideline recommendations are enabled; enum NoYes." },
      { name: "GridId", type: "String", note: "Compensation grid (structure) the plan uses." },
      { name: "HireRule", type: "Enum", note: "How new hires are handled; enum HRMCompHireRule." },
      { name: "MarketPriceIndicator", type: "Enum", note: "Whether the plan is flagged as a market-price indicator; enum NoYes." },
      { name: "PayFrequencyId", type: "String", note: "Pay frequency applied to the plan." },
      { name: "PlanId", type: "String", note: "Natural key of the fixed plan." },
      { name: "RestrictAccess", type: "Enum", note: "Whether access to the plan is restricted; enum NoYes." },
      { name: "Tolerance", type: "Enum", note: "Out-of-range tolerance; enum HRMCompTolerance." },
      { name: "Type", type: "Enum", note: "Compensation type; enum HcmCompensationType." },
      { name: "ValidFrom", type: "Date", note: "Start of the plan's validity." },
      { name: "ValidTo", type: "Date", note: "End of the plan's validity." },
    ],
  },

  HRMCompVarPlanTable: {
    name: "HRMCompVarPlanTable",
    description: "Variable compensation plan: award basis, leverage curve, vesting and unit configuration for a variable plan. Separate from the fixed plan — both are business tables under the HRMComp prefix.",
    module: "Human Resources",
    fields: [
      { name: "AwardBasis", type: "Enum", note: "What the award is based on; enum HRMCompVarAwardBasis." },
      { name: "AwardBasisCalculation", type: "Enum", note: "How the award basis is calculated; enum HRMCompVarPlanAwardBasis." },
      { name: "CalcType", type: "Enum", note: "Calculation type for the award; enum HRMCompVarPlanCalcType." },
      { name: "Description", type: "String", note: "Plan description." },
      { name: "EnableEnrollment", type: "Enum", note: "Whether enrollment is enabled; enum NoYes." },
      { name: "EnableLevels", type: "Enum", note: "Whether level overrides are enabled; enum NoYes." },
      { name: "EnableRecommendation", type: "Enum", note: "Whether guideline recommendations are enabled; enum NoYes." },
      { name: "HireRule", type: "Enum", note: "How new hires are handled; enum HRMCompHireRule." },
      { name: "Leverage100Percent", type: "Real", note: "Payout percentage at 100% of objective." },
      { name: "LeverageMaximum", type: "Real", note: "Upper bound of the leverage curve." },
      { name: "LeverageMinimum", type: "Real", note: "Lower bound of the leverage curve." },
      { name: "LeverageOverObjective", type: "Real", note: "Leverage applied above objective." },
      { name: "LeverageToleranceMax", type: "Enum", note: "Upper tolerance on the leverage curve; enum HRMCompTolerance." },
      { name: "LeverageToleranceMin", type: "Enum", note: "Lower tolerance on the leverage curve; enum HRMCompTolerance." },
      { name: "LeverageUnderObjective", type: "Real", note: "Leverage applied below objective." },
      { name: "PercentOfBasis", type: "Real", note: "Award percentage applied to the award basis." },
      { name: "PlanId", type: "String", note: "Natural key of the variable plan." },
      { name: "RestrictAccess", type: "Enum", note: "Whether access to the plan is restricted; enum NoYes." },
      { name: "TypeId", type: "String", note: "Variable plan type." },
      { name: "UnitCurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the plan's units." },
      { name: "UnitRelationship", type: "Enum", note: "Whether the plan is unit-based; enum NoYes." },
      { name: "UnitValue", type: "Real", note: "Value of one unit." },
      { name: "UnitsReal", type: "Real", note: "Number of units granted." },
      { name: "ValidFrom", type: "Date", note: "Start of the plan's validity." },
      { name: "ValidTo", type: "Date", note: "End of the plan's validity." },
      { name: "VestingId", type: "String", note: "Vesting schedule applied to the plan." },
    ],
  },

  HRMCompEligibility: {
    name: "HRMCompEligibility",
    description: "Compensation eligibility rule — the job, job function, job type, department, union and location criteria that decide which workers a compensation plan applies to. Distinct from benefit eligibility.",
    module: "Human Resources",
    fields: [
      { name: "CompLocation", type: "Int64", note: "Compensation location criterion." },
      { name: "Department", type: "Int64", fkTarget: "OMOperatingUnit.RecId", note: "Department criterion; an OMOperatingUnit reference." },
      { name: "Description", type: "String", note: "Rule description." },
      { name: "EligibilityId", type: "String", note: "Natural key of the eligibility rule." },
      { name: "EnableLevels", type: "Enum", note: "Whether level overrides apply; enum NoYes." },
      { name: "Job", type: "Int64", note: "Job criterion." },
      { name: "JobFunction", type: "Int64", note: "Job function criterion." },
      { name: "JobType", type: "Int64", note: "Job type criterion." },
      { name: "PlanId", type: "String", note: "The compensation plan the rule applies to." },
      { name: "PlanType", type: "Enum", note: "Whether the rule targets a fixed or variable plan; enum HRMCompPlanType." },
      { name: "Unions", type: "Int64", note: "Union criterion." },
      { name: "ValidFrom", type: "Date", note: "Start of the rule's validity." },
      { name: "ValidTo", type: "Date", note: "End of the rule's validity." },
    ],
  },

  HRMCompEvent: {
    name: "HRMCompEvent",
    description: "Compensation event header — one loaded compensation process run, with its load date, lock state, error status and the process it was loaded for. Events carry the per-worker compensation lines that the process awards.",
    module: "Human Resources",
    fields: [
      { name: "ErrorStatus", type: "Enum", note: "Load error status of the event; enum HRMCompEventErrorStatus." },
      { name: "EventId", type: "String", note: "Natural key of the compensation event." },
      { name: "LoadDate", type: "Date", note: "Date the event was loaded." },
      { name: "Locked", type: "Enum", note: "Whether the event is locked for editing; enum NoYes." },
      { name: "ProcessId", type: "String", fkTarget: "HRMCompProcess", note: "The compensation process the event belongs to." },
    ],
  },

  HRMCompProcess: {
    name: "HRMCompProcess",
    description: "Compensation process — the cycle configuration a run of compensation events executes against: cycle dates, point-in-time date, pro-rate hire date and process type.",
    module: "Human Resources",
    fields: [
      { name: "CycleFromDate", type: "Date", note: "Start of the compensation cycle." },
      { name: "CycleToDate", type: "Date", note: "End of the compensation cycle." },
      { name: "Description", type: "String", note: "Process description." },
      { name: "EnableFromMenu", type: "Enum", note: "Whether the process can be started from the menu; enum NoYes." },
      { name: "LoadDate", type: "Date", note: "Date the process was loaded." },
      { name: "PointInTimeDate", type: "Date", note: "Point-in-time date used when the process evaluates compensation." },
      { name: "ProRateHireDate", type: "Date", note: "Hire date used to pro-rate awards." },
      { name: "ProcessId", type: "String", note: "Natural key of the compensation process." },
      { name: "TransActiveDate", type: "Date", note: "Date the resulting compensation transactions become active." },
      { name: "Type", type: "Enum", note: "Process type; enum HRMCompProcessType." },
    ],
  },

  HcmCompensationLevel: {
    name: "HcmCompensationLevel",
    description: "Compensation level — a named level (with a type and sequence) that compensation structures and eligibility levels refer to. Level setup only; it holds no worker or plan assignment.",
    module: "Human Resources",
    fields: [
      { name: "CompensationLevelId", type: "String", note: "Natural key of the compensation level." },
      { name: "Description", type: "String", note: "Level description." },
      { name: "LineNum", type: "Real", note: "Display and ordering sequence." },
      { name: "Type", type: "Enum", note: "Compensation type the level belongs to; enum HcmCompensationType." },
    ],
  },

  HcmBenefitType: {
    name: "HcmBenefitType",
    description: "Benefit type — the category a benefit plan belongs to (medical, dental, life, retirement and so on), with its payroll category and concurrent-enrollment rule.",
    module: "Human Resources",
    fields: [
      { name: "BenefitTypeId", type: "String", note: "Natural key of the benefit type." },
      { name: "ConcurrentEnrollment", type: "Enum", note: "How concurrent enrollments of this type are handled." },
      { name: "Description", type: "String", note: "Type description." },
      { name: "PayrollCategory", type: "Enum", note: "Payroll category the type posts under." },
    ],
  },

  HcmBenefitOption: {
    name: "HcmBenefitOption",
    description: "A coverage option, such as employee only or family. It stands alone; HcmBenefit combines it with a plan.",
    module: "Human Resources",
    fields: [
      { name: "BenefitOptionID", type: "String", note: "Natural key of the benefit option." },
      { name: "Description", type: "String", note: "Option description." },
      { name: "IsBeneficiaryOption", type: "Enum", note: "Whether the option is a beneficiary (not worker) coverage; enum NoYes." },
      { name: "IsDependentOption", type: "Enum", note: "Whether the option covers dependents; enum NoYes." },
    ],
  },

  HcmBenefitEligibilityRule: {
    name: "HcmBenefitEligibilityRule",
    description: "Benefit eligibility rule — points at the expression (XPath query) that decides eligibility, or at a system policy rule. This is the benefit-side eligibility mechanism; compensation eligibility is HRMCompEligibility.",
    module: "Human Resources",
    fields: [
      { name: "ExpressionTable", type: "Int64", note: "The expression record holding the eligibility query." },
      { name: "IsExpressionChanged", type: "Enum", note: "Whether the referenced expression has changed since the rule was configured; enum NoYes." },
    ],
  },

  HcmBenefitEligibility: {
    name: "HcmBenefitEligibility",
    description: "Benefit eligibility process — one eligibility run with its event type, enrollment window, effective date, processing status and last processed date.",
    module: "Human Resources",
    fields: [
      { name: "BenefitEligibilityEvent", type: "Enum", note: "The event that triggered eligibility evaluation." },
      { name: "BenefitEligibilityId", type: "String", note: "Natural key of the eligibility record." },
      { name: "DaysToEnroll", type: "Int", note: "Enrollment window in days." },
      { name: "Description", type: "String", note: "Description of the eligibility record." },
      { name: "EligibilityEffectiveDate", type: "UtcDateTime", note: "Date the eligibility takes effect." },
      { name: "EnrollmentFromDate", type: "UtcDateTime", note: "First date enrollment is allowed." },
      { name: "LastProcessedDate", type: "Date", note: "Last date the eligibility was processed." },
      { name: "ProcessStatus", type: "Enum", note: "Processing status of the eligibility run." },
    ],
  },

  HcmLeaveType: {
    name: "HcmLeaveType",
    description: "Leave type definition. Carries the type identifier, its description and the payroll earning code it posts to; the leave taken against it lives on HcmEmploymentLeave and the vacation balance on HcmEmploymentVacation.",
    module: "Human Resources",
    fields: [
      { name: "EarningCode", type: "Int64", fkTarget: "PayrollEarningCode.RecId", note: "Payroll earning code the leave type posts to." },
      { name: "LeaveTypeID", type: "String", note: "Natural key of the leave type." },
      { name: "description", type: "String", note: "Leave type description." },
    ],
  },

  HcmEmploymentLeave: {
    name: "HcmEmploymentLeave",
    description: "Leave taken by an employment period — one row per leave absence with its leave type and start/end dates. This is the record of leave actually registered against the employment.",
    module: "Human Resources",
    fields: [
      { name: "Employment", type: "Int64", fkTarget: "HcmEmployment.RecId", note: "The employment period the leave belongs to." },
      { name: "EndDate", type: "Date", note: "Last day of the leave." },
      { name: "LeaveType", type: "Int64", fkTarget: "HcmLeaveType.RecId", note: "The leave type taken." },
      { name: "Note", type: "String", note: "Free-text note on the leave." },
      { name: "StartDate", type: "Date", note: "First day of the leave." },
    ],
  },

  HcmEmploymentVacation: {
    name: "HcmEmploymentVacation",
    description: "Vacation and holiday entitlement for an employment period: hours total, taken, carried over and left, plus the holiday pay flags. One record per employment validity period.",
    module: "Human Resources",
    fields: [
      { name: "Employment", type: "Int64", fkTarget: "HcmEmployment.RecId", note: "The employment period the entitlement belongs to." },
      { name: "HolidaysPerYear", type: "Real", note: "Number of holidays granted per year." },
      { name: "VacationHoursCarriedOver", type: "Real", note: "Vacation hours carried over from the previous period." },
      { name: "VacationHoursLeft", type: "Real", note: "Vacation hours still available." },
      { name: "VacationHoursTaken", type: "Real", note: "Vacation hours taken." },
      { name: "VacationHoursTotal", type: "Real", note: "Total vacation hours granted." },
      { name: "VacationPay", type: "Real", note: "Vacation pay amount." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of the entitlement period." },
      { name: "ValidTo", type: "UtcDateTime", note: "End of the entitlement period." },
      { name: "isPaidHolidays", type: "Enum", note: "Whether holidays are paid." },
      { name: "isPaidPersonalDays", type: "Enum", note: "Whether personal days are paid." },
      { name: "isPaidVacation", type: "Enum", note: "Whether vacation is paid." },
    ],
  },

  HcmEmploymentTerm: {
    name: "HcmEmploymentTerm",
    description: "The agreed terms of an employment for a period. It is not the termination: that sets the end date on HcmEmployment.",
    module: "Human Resources",
    fields: [
      { name: "AgreementTerm", type: "Int64", note: "The agreement term applied to the employment." },
      { name: "Employment", type: "Int64", fkTarget: "HcmEmployment.RecId", note: "The employment period the term applies to." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of the term." },
      { name: "ValidTo", type: "UtcDateTime", note: "End of the term." },
    ],
  },

  HcmBenefit: {
    name: "HcmBenefit",
    description: "One combination of a benefit plan and an option that a worker can enroll in. The enrollment of a worker is a separate record.",
    module: "Human Resources",
    fields: [
      { name: "BenefitId", type: "String", note: "Natural key of the benefit enrollment." },
      { name: "BenefitOption", type: "Int64", fkTarget: "HcmBenefitOption.RecId", note: "The coverage option selected." },
      { name: "BenefitPlan", type: "Int64", fkTarget: "HcmBenefitPlan.RecId", note: "The benefit plan enrolled in." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Start of the enrollment." },
      { name: "ValidTo", type: "UtcDateTime", note: "End of the enrollment." },
    ],
  },

  HcmBenefitPlan: {
    name: "HcmBenefitPlan",
    description: "A benefit plan of the older benefits model, for example a medical plan. HcmBenefit combines it with an option.",
    module: "Human Resources",
    fields: [
      { name: "ACAReportable", type: "Enum", note: "Whether the plan is ACA reportable; enum NoYes." },
      { name: "BenefitPlanID", type: "String", note: "Natural key of the benefit plan." },
      { name: "BenefitType", type: "Int64", fkTarget: "HcmBenefitType.RecId", note: "The benefit type the plan belongs to." },
      { name: "Description", type: "String", note: "Plan description." },
      { name: "PayrollImpact", type: "Enum", note: "How the plan affects payroll." },
    ],
  },

  BusinessProcessHeader: {
    name: "BusinessProcessHeader",
    description: "One business process instance such as an onboarding or offboarding journey for a worker, created when the process is launched from a template.",
    module: "Human Resources",
    fields: [
      { name: "ProcessId", type: "Guid", note: "Unique identifier of this business process instance." },
      { name: "Name", type: "String", note: "Name of the business process instance." },
      { name: "ProcessType", type: "Enum", note: "Kind of checklist: onboarding, offboarding or transition." },
      { name: "SourceTemplate", type: "Int64", note: "Template the process was created from, which defines its tasks." },
      { name: "Status", type: "Enum", note: "Current progress of the process: not started, in progress, completed or canceled." },
      { name: "ProcessOwner", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker responsible for owning and driving the process." },
      { name: "HcmWorker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker the business process is being run for." },
      { name: "TargetDate", type: "Date", note: "Date the process is intended to be finished by." },
      { name: "StartDateTime", type: "UtcDateTime", note: "Date and time the process started." },
      { name: "EndDateTime", type: "UtcDateTime", note: "Date and time the process ended or was closed." },
    ],
  },

  BusinessProcessTask: {
    name: "BusinessProcessTask",
    description: "One task inside a business process instance, written when the process is started and updated as the task is carried out.",
    module: "Human Resources",
    fields: [
      { name: "ProcessHeader", type: "Int64", fkTarget: "BusinessProcessHeader.RecId", note: "Business process this task belongs to." },
      { name: "TaskId", type: "Guid", note: "Unique identifier of this task." },
      { name: "Name", type: "String", note: "Name of the task shown to the people working on it." },
      { name: "DueDate", type: "Date", note: "Date by which the task should be completed." },
      { name: "Status", type: "Enum", note: "Current progress of the task: not started, in progress, completed or canceled." },
      { name: "AssignedWorker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker the task is assigned to." },
      { name: "AssignedPosition", type: "Int64", fkTarget: "HcmPosition.RecId", note: "Position the task is assigned to." },
      { name: "CompletionDateTime", type: "UtcDateTime", note: "Date and time the task was completed." },
      { name: "IsOptional", type: "Enum", note: "Whether the task is optional." },
      { name: "TemplateTask", type: "Int64", note: "Template task this task was created from." },
    ],
  },

  BenefitPlan: {
    name: "BenefitPlan",
    description: "One benefit plan offering such as medical or life coverage that workers can enroll in, set up when the plan is configured.",
    module: "Human Resources",
    fields: [
      { name: "PlanId", type: "String", note: "Identifier of the benefit plan." },
      { name: "Program", type: "Int64", note: "Benefit program the plan belongs to." },
      { name: "PlanType", type: "Int64", fkTarget: "BenefitPlanType.RecId", note: "Plan type category this benefit plan is grouped under." },
      { name: "PlanTypeCode", type: "Enum", note: "Kind of coverage the plan provides, such as medical, dental, vision or life." },
      { name: "LegalEntity", type: "Int64", fkTarget: "CompanyInfo.RecId", note: "Legal entity that offers this benefit plan." },
      { name: "Status", type: "Enum", note: "Whether the plan is active, inactive or closed." },
      { name: "InceptionDate", type: "Date", note: "Date the benefit plan takes effect." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Date and time the plan record becomes effective." },
      { name: "ValidTo", type: "UtcDateTime", note: "Date and time the plan record stops being effective." },
      { name: "PlanContribution", type: "Enum", note: "Who contributes to the plan cost: employee only, employer only or both." },
    ],
  },

  BenefitPlanType: {
    name: "BenefitPlanType",
    description: "One category of benefit plan such as medical or dental, configured once and referenced by benefit plans.",
    module: "Human Resources",
    fields: [
      { name: "PlanTypeId", type: "String", note: "Identifier of the benefit plan type." },
      { name: "PlanTypeCode", type: "Enum", note: "Kind of coverage this type represents, such as medical, dental or life." },
      { name: "Description", type: "String", note: "Text describing the plan type." },
      { name: "ConcurrentEnrollment", type: "Enum", note: "Whether a worker may be enrolled in more than one plan of this type at once." },
      { name: "DesigneeType", type: "Enum", note: "Type of designee or dependent allowed for this plan type." },
    ],
  },

  BenefitCoverageOption: {
    name: "BenefitCoverageOption",
    description: "One coverage option offered under a benefit plan, such as employee-only or family coverage, set up when configuring plan options.",
    module: "Human Resources",
    fields: [
      { name: "CoverageOptionId", type: "String", note: "Identifier of the coverage option." },
      { name: "CoverageCode", type: "Enum", note: "Level or basis of coverage, such as employee only, family or a multiple of salary." },
      { name: "Description", type: "String", note: "Text describing the coverage option." },
      { name: "Status", type: "Enum", note: "Whether the coverage option is active or inactive." },
      { name: "Percent", type: "Real", note: "Percentage of salary or base amount that the option covers." },
      { name: "PercentMinimum", type: "Real", note: "Lowest percentage a worker may elect for this option." },
      { name: "PercentMaximum", type: "Real", note: "Highest percentage a worker may elect for this option." },
      { name: "MaxNumberOfDepBen", type: "Int", note: "Maximum number of dependents allowed under this option." },
    ],
  },

  BenefitEligibilityRule: {
    name: "BenefitEligibilityRule",
    description: "One benefits eligibility rule defining which workers qualify for a plan, set up when eligibility rules are configured.",
    module: "Human Resources",
    fields: [
      { name: "EligibilityRuleId", type: "String", note: "Identifier of the eligibility rule." },
      { name: "Description", type: "String", note: "Text describing the eligibility rule." },
      { name: "EmplStatus", type: "Enum", note: "Employment status a worker must have to qualify under this rule." },
      { name: "EmployeeType", type: "Enum", note: "Employment type a worker must have, such as employee or contractor." },
      { name: "EmploymentCategoryId", type: "String", note: "Employment category a worker must belong to when the category check is used." },
      { name: "NewHireEnrollmentPeriod", type: "Int", note: "Number of days after the hire date in which a new hire stays eligible to enroll." },
      { name: "ValidFrom", type: "UtcDateTime", note: "Date and time the rule becomes effective." },
      { name: "ValidTo", type: "UtcDateTime", note: "Date and time the rule stops being effective." },
      { name: "FormerEmploymentStatus", type: "Enum", note: "Previous employment status a worker may have had to still qualify." },
    ],
  },

  BenefitPlanEmployee: {
    name: "BenefitPlanEmployee",
    description: "One worker's enrollment in a benefit plan for a coverage period, written when the worker enrolls, waives or changes coverage.",
    module: "Human Resources",
    fields: [
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker covered by this enrollment." },
      { name: "Plan", type: "Int64", fkTarget: "BenefitPlan.RecId", note: "Benefit plan the worker is enrolled in." },
      { name: "Program", type: "Int64", note: "Benefit program the enrollment belongs to." },
      { name: "PlanTypeCode", type: "Enum", note: "Kind of coverage enrolled in, such as medical, dental or life." },
      { name: "Status", type: "Enum", note: "Whether the worker selected or waived this plan, or has not chosen yet." },
      { name: "CoverageOption", type: "Int64", fkTarget: "BenefitCoverageOption.RecId", note: "Coverage option chosen for the enrollment." },
      { name: "CoverageStartDate", type: "Date", note: "Date the worker's coverage starts." },
      { name: "CoverageEndDate", type: "Date", note: "Date the worker's coverage ends." },
      { name: "EnrollmentConfirmed", type: "Enum", note: "Whether the enrollment has been confirmed." },
      { name: "LifeEvent", type: "Enum", note: "Whether this version of the enrollment comes from a life event." },
    ],
  },

  LeavePlan: {
    name: "LeavePlan",
    description: "One leave plan defining how leave accrues for enrolled workers, set up when leave plans are configured.",
    module: "Human Resources",
    fields: [
      { name: "Name", type: "String", note: "Name of the leave plan." },
      { name: "Description", type: "String", note: "Text describing the leave plan." },
      { name: "Type", type: "Int64", fkTarget: "LeaveType.RecId", note: "Leave type the plan accrues balances for." },
      { name: "StartDate", type: "Date", note: "Date the leave plan becomes active." },
      { name: "AccrualFrequency", type: "Enum", note: "How often leave accrues under the plan, such as daily, monthly or annually." },
      { name: "AccrualPeriodBasis", type: "Enum", note: "Period used as the basis for calculating accrual." },
      { name: "Policy", type: "Int64", note: "Buy and sell policy applied to this leave plan." },
    ],
  },

  LeaveType: {
    name: "LeaveType",
    description: "One leave type such as annual leave or parental leave, set up when leave types are configured.",
    module: "Human Resources",
    fields: [
      { name: "Type", type: "String", note: "Identifier of the leave type." },
      { name: "Description", type: "String", note: "Text describing the leave type." },
      { name: "Category", type: "Enum", note: "Whether the leave is scheduled or unscheduled." },
      { name: "RequestType", type: "Enum", note: "Whether requests of this type are time off or leave of absence." },
      { name: "LeaveAmountUnit", type: "Enum", note: "Unit leave for this type is requested and tracked in: hours or days." },
      { name: "RoundingType", type: "Enum", note: "How requested leave amounts are rounded." },
      { name: "RoundingPrecision", type: "Real", note: "Step size used when rounding requested leave amounts." },
      { name: "CarryForwardLeaveType", type: "Int64", fkTarget: "LeaveType.RecId", note: "Leave type that carried-forward balances from this type are moved into." },
      { name: "ExpirationRuleDuration", type: "Int", note: "How long a carried-forward balance stays valid, in days or months." },
      { name: "EarningCode", type: "Int64", fkTarget: "PayrollEarningCode.RecId", note: "Payroll earning code associated with this leave type." },
    ],
  },

  LeaveEnrollment: {
    name: "LeaveEnrollment",
    description: "One worker's enrollment in a leave plan defining when the worker accrues leave, written when the worker is enrolled in the plan.",
    module: "Human Resources",
    fields: [
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker enrolled in the leave plan." },
      { name: "Plan", type: "Int64", fkTarget: "LeavePlan.RecId", note: "Leave plan the worker is enrolled in." },
      { name: "StartDate", type: "Date", note: "Date the worker's enrollment starts." },
      { name: "EndDate", type: "Date", note: "Date the worker's enrollment ends." },
      { name: "IsAccrualSuspended", type: "Enum", note: "Whether accrual is switched off for this enrollment." },
      { name: "AccrualStartDate", type: "Date", note: "Date from which leave starts accruing for the worker." },
      { name: "CustomDate", type: "Date", note: "Custom date used as the basis for tier or accrual calculation." },
      { name: "TierBasis", type: "Enum", note: "What decides the accrual tier of the worker: a date, such as the hire or seniority date, or the hours worked." },
    ],
  },

  LeaveRequest: {
    name: "LeaveRequest",
    description: "One leave request header submitted by or for a worker, written when the request is created and updated through approval.",
    module: "Human Resources",
    fields: [
      { name: "RequestId", type: "String", note: "Identifier of the leave request." },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker the leave request is for." },
      { name: "RequestDate", type: "Date", note: "Date the leave request was raised." },
      { name: "Status", type: "Enum", note: "Approval status of the request, such as submitted, approved, denied or canceled." },
      { name: "LeaveClassification", type: "Enum", note: "Whether the request is time off or a leave of absence." },
      { name: "Comment", type: "String", note: "Comment entered with the leave request." },
      { name: "SubmittedByUser", type: "String", fkTarget: "UserInfo.id", note: "User account that submitted the leave request." },
      { name: "ReasonCode", type: "Int64", fkTarget: "HcmReasonCode.RecId", note: "Reason code given for the leave request." },
      { name: "IsSubmittedOnBehalfOf", type: "Enum", note: "Whether the request was submitted on the worker's behalf." },
    ],
  },

  LeaveRequestDetail: {
    name: "LeaveRequestDetail",
    description: "One dated line of a leave request showing the leave type and amount taken, written when the request is created or changed.",
    module: "Human Resources",
    fields: [
      { name: "Request", type: "Int64", fkTarget: "LeaveRequest.RecId", note: "Leave request this detail line belongs to." },
      { name: "LeaveType", type: "Int64", fkTarget: "LeaveType.RecId", note: "Leave type requested on this day." },
      { name: "LeaveDate", type: "Date", note: "Date the leave is taken." },
      { name: "Amount", type: "Real", note: "Leave amount requested for this date." },
      { name: "HalfDayDefinition", type: "Enum", note: "Which half of the day is taken when the request is for a half day." },
    ],
  },

  LeaveBankTransaction: {
    name: "LeaveBankTransaction",
    description: "One movement in a worker's leave balance ledger such as accrual, request or adjustment, written whenever the balance changes.",
    module: "Human Resources",
    fields: [
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker whose leave balance changed." },
      { name: "LeaveType", type: "Int64", fkTarget: "LeaveType.RecId", note: "Leave type the transaction affects." },
      { name: "LeavePlan", type: "Int64", fkTarget: "LeavePlan.RecId", note: "Leave plan the transaction was generated from." },
      { name: "TransactionDate", type: "Date", note: "Date the balance transaction took effect." },
      { name: "TransactionType", type: "Enum", note: "Kind of balance movement, such as accrual, request, grant or adjustment." },
      { name: "Amount", type: "Real", note: "Signed leave quantity added to or deducted from the balance." },
      { name: "HalfDayDefinition", type: "Enum", note: "Which half of the day the transaction covers when it is a half day." },
      { name: "Comment", type: "String", note: "Comment recorded with the balance transaction." },
      { name: "ReasonCode", type: "Int64", fkTarget: "HcmReasonCode.RecId", note: "Reason code explaining the balance transaction." },
      { name: "TransactionNumber", type: "Real", note: "Line number within the same worker, leave type, transaction type and date; not a unique id." },
    ],
  },

  HcmWorkerAction: {
    name: "HcmWorkerAction",
    description: "Personnel action header recording a planned or completed change to a worker, created when the action is submitted.",
    module: "Human Resources",
    fields: [
      { name: "WorkerReference", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker the personnel action applies to." },
      { name: "ActionState", type: "Int64", fkTarget: "HcmActionState.RecId", note: "State record holding the action's processing status and workflow information." },
      { name: "EffectiveOn", type: "UtcDateTime", note: "Date and time the personnel action takes effect." },
      { name: "PersonnelActionOriginationPoint", type: "Enum", note: "Where the action originated, such as a worker hire, transfer or termination." },
    ],
  },

  HcmWorkerActionTerminate: {
    name: "HcmWorkerActionTerminate",
    description: "Termination details of a worker personnel action, written when the termination is submitted as an action.",
    module: "Human Resources",
    fields: [
      { name: "ActionState", type: "Int64", fkTarget: "HcmActionState.RecId", note: "Personnel action this termination detail belongs to." },
      { name: "TerminationDate", type: "UtcDateTime", note: "Date the worker's termination takes effect." },
      { name: "LastDayWorked", type: "UtcDateTime", note: "Last day the worker works before termination." },
      { name: "TerminationReasonCode", type: "Int64", fkTarget: "HcmReasonCode.RecId", note: "Reason code explaining why the worker is being terminated." },
      { name: "TerminateBenefits", type: "Enum", note: "Whether the worker's benefit enrollments end on termination." },
      { name: "TerminateFixedComp", type: "Enum", note: "Whether the worker's fixed compensation ends on termination." },
      { name: "TerminateVarComp", type: "Enum", note: "Whether the worker's variable compensation awards end on termination." },
      { name: "AllowRehire", type: "Enum", note: "Whether the worker is eligible to be rehired later." },
      { name: "BenefitsEndDateTime", type: "UtcDateTime", note: "Date and time the worker's benefits end." },
    ],
  },

  HcmWorkerRehire: {
    name: "HcmWorkerRehire",
    description: "Rehire eligibility detail for a worker, written when the worker's termination is processed.",
    module: "Human Resources",
    fields: [
      { name: "WorkerReference", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker the rehire eligibility applies to." },
      { name: "AllowRehire", type: "Enum", note: "Whether the worker is eligible to be rehired." },
    ],
  },

  // ── Service tables ──────────────────────────────
  SMAAgreementTable: {
    name: "SMAAgreementTable",
    description: "Service agreement header — defines the master terms, validity period, grouping rules, and project linkage for a recurring service agreement. Customer is accessed indirectly via ProjId → ProjTable.CustAccount (no direct CustAccount FK in CDM).",
    module: "Service Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/servicemanagement/worksheetheader/smaagreementtable",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "AgreementId", type: "String", note: "Natural key / human-readable agreement identifier" },
      { name: "AgreementGroupId", type: "String", note: "FK → SMAAgreementGroup (for sorting/filtering)" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable – mandatory; drives customer, cost posting, and billing" },
      { name: "StartDate", type: "Date", note: "Agreement validity start" },
      { name: "EndDate", type: "Date", note: "Agreement validity end; nullable" },
      { name: "Suspended", type: "Enum", note: "NoYes enum – if 1, no service orders can be generated from this agreement" },
      { name: "GroupBy", type: "Enum", note: "How created service orders are grouped: per agreement, service task, employee or service object" },
      { name: "WorkerServiceResponsible", type: "Int64", fkTarget: "HcmWorker.RecId", note: "FK → HcmWorker – default responsible technician" },
      { name: "ServiceLevelAgreementId", type: "String", note: "FK → SMAServiceLevelAgreementTable; nullable" },
      { name: "ActivityTypeId", type: "String", note: "FK → smmActivityTypeGroup – activity type stamped on the CRM activity for the agreement." },
      { name: "AgreementDescription", type: "String", note: "Free-text description of the agreement, shown on agreement lists." },
      { name: "ContactPersonId", type: "String", note: "FK → ContactPerson – customer contact for the visit." },
      { name: "ContinuousService_IN", type: "Enum", note: "NoYes – India continuous-service indicator consumed by the service tax rules." },
      { name: "ServiceEventGroup_IN", type: "String", note: "India service-event group code consumed by the service tax rules." },
      { name: "TemplateGroupId", type: "String", note: "FK → SMATemplateGroup – default task/object template applied to orders generated from the agreement." },
      { name: "WorkerPreferredTechnician", type: "Int64", fkTarget: "HcmWorker.RecId", note: "FK → HcmWorker – customer-preferred technician; nullable." },
    ],
  },

  SMAAgreementLine: {
    name: "SMAAgreementLine",
    description: "Service agreement line — defines a specific service work item within an agreement: what is done (transaction type), how often (interval), by whom (worker), on which object, and to which project category.",
    module: "Service Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/servicemanagement/worksheetline/smaagreementline",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "AgreementId", type: "String", fkTarget: "SMAAgreementTable.AgreementId", note: "FK → SMAAgreementTable.AgreementId – parent header (readonly)" },
      { name: "AgreementLineNum", type: "Int", note: "Line number within the agreement (readonly)" },
      { name: "TransactionType", type: "Enum", note: "Kind of line: hour = 1, expense = 2, item = 3, fee = 4" },
      { name: "ProjCategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "FK → ProjCategory – service or cost category for posting" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable – inherited from header (readonly)" },
      { name: "IntervalId", type: "String", note: "FK → SMAAgreementInterval – how often service orders are auto-generated; nullable" },
      { name: "ServiceObjectRelationId", type: "String", fkTarget: "SMAServiceObjectRelation.ServiceObjectRelationId", note: "FK → SMAServiceObjectRelation – which object instance is covered; nullable" },
      { name: "ServiceTaskId", type: "String", note: "FK → SMAServiceTask – work task classification; nullable" },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "FK → HcmWorker – assigned technician for this line; nullable" },
      { name: "Suspended", type: "Enum", note: "NoYes – stops auto-generation of orders for this specific line" },
      { name: "ActivityNumber", type: "String", fkTarget: "smmActivities.ActivityNumber", note: "FK → smmActivities – CRM activity created for the line; nullable." },
      { name: "DefaultDimension", type: "Int64", note: "FK → DimensionAttributeValueSet – financial dimensions stamped on the posted line." },
      { name: "Description", type: "String", note: "Free-text order description shown on the order and the dispatch board." },
      { name: "DescriptionService", type: "String", note: "Service description printed on the service report for this line." },
      { name: "EndDate", type: "Date", note: "Date the line coverage ends; nullable." },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "FK → InventDim – inventory dimensions for an item-type line; nullable." },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "FK → InventTable – item serviced by an item-type line; nullable." },
      { name: "ItemSetupType", type: "Enum", note: "Whether the item is consumed directly or becomes an item requirement" },
      { name: "ProjCurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "FK → Currency – sales currency used for project posting." },
      { name: "ProjLinePropertyId", type: "String", fkTarget: "ProjLineProperty.LinePropertyId", note: "FK → ProjLineProperty – line property that drives billable/chargeable handling." },
      { name: "ProjTaxGroupId", type: "String", fkTarget: "TaxGroupHeading.TaxGroup", note: "FK → TaxGroupHeading – sales tax group for posting." },
      { name: "ProjTaxItemGroupId", type: "String", fkTarget: "TaxItemGroupHeading.TaxItemGroup", note: "FK → TaxItemGroupHeading – item sales tax group for posting." },
      { name: "ProjTransTxt", type: "String", note: "Transaction text written on the project transaction." },
      { name: "Qty", type: "Real", note: "Quantity covered per interval (hours or units, per TransactionType)." },
      { name: "ServiceObjectId", type: "String", fkTarget: "SMAServiceObjectTable.ServiceObjectId", note: "FK → SMAServiceObjectTable – service object worked on; nullable." },
      { name: "ServiceTimeEndBefore", type: "Time", note: "Latest time of day the work must finish; nullable." },
      { name: "ServiceTimeStartAfter", type: "Time", note: "Earliest time of day the work may start; nullable." },
      { name: "StartDate", type: "Date", note: "Date the line coverage starts." },
      { name: "TimeAgreementId", type: "String", note: "FK → SMATimeAgreement – time agreement constraining the allowed service window." },
      { name: "Unit", type: "String", note: "FK → UnitOfMeasure – unit of measure for Qty." },
    ],
  },

  SMAServiceOrderTable: {
    name: "SMAServiceOrderTable",
    description: "Service order header — represents a planned or ad-hoc service visit to a customer site. Can be generated automatically from a service agreement or created manually. Tracks stage, priority, and technician assignment.",
    module: "Service Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/servicemanagement/worksheetheader/smaserviceordertable",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "ServiceOrderId", type: "String", note: "Natural key – auto-generated order number (readonly)" },
      { name: "AgreementId", type: "String", fkTarget: "SMAAgreementTable.AgreementId", note: "FK → SMAAgreementTable.AgreementId – nullable; null if created without an agreement" },
      { name: "CustAccount", type: "String", fkTarget: "CustTable.AccountNum", note: "FK → CustTable – customer being serviced" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable – associated project for cost/revenue posting; nullable" },
      { name: "ServiceDateTime", type: "UtcDateTime", note: "Preferred service date and time; nullable" },
      { name: "StageId", type: "String", note: "FK → SMAStageTable – workflow stage of the order (readonly)" },
      { name: "Priority", type: "Enum", note: "Enum – order priority level; nullable" },
      { name: "WorkerResponsible", type: "Int64", fkTarget: "HcmWorker.RecId", note: "FK → HcmWorker – technician responsible for the order; nullable" },
      { name: "SignOff", type: "Enum", note: "NoYes – whether the order has been signed off by the technician" },
      { name: "ActivityNumber", type: "String", fkTarget: "smmActivities.ActivityNumber", note: "Activity that belongs to the service order; each line can have its own" },
      { name: "ActivityTypeId", type: "String", note: "Type of the activity that belongs to the service order" },
      { name: "AddressRefRecId", type: "Int64", note: "Surrogate key of the order address record; interpreted through AddressRefTableId." },
      { name: "AddressRefTableId", type: "Int", note: "Table id of the order address record; with AddressRefRecId forms a polymorphic address pointer." },
      { name: "CalendarConflict", type: "Enum", note: "NoYes – the service time conflicts with the technician calendar." },
      { name: "CertifiedPayroll", type: "Enum", note: "NoYes – the order falls under certified-payroll reporting." },
      { name: "Compliance", type: "Real", note: "Service-level-agreement compliance percentage recorded for the order." },
      { name: "ContactPersonId", type: "String", note: "FK → ContactPerson – customer contact for the visit." },
      { name: "Description", type: "String", note: "Free-text order description shown on the order and the dispatch board." },
      { name: "IncomingWebOrder", type: "Enum", note: "NoYes – the order arrived through the web channel." },
      { name: "Origin", type: "Enum", note: "Enum SMAServiceOrderOrigin – how the parent order was created." },
      { name: "Progress", type: "Enum", note: "Enum SMAServiceOrderProgress – progress of the order through its stages." },
      { name: "ServiceAddressName", type: "String", note: "Name on the address where the service is performed." },
      { name: "ServiceLevelAgreement", type: "String", note: "FK → SMAServiceLevelAgreementTable – SLA applied to this order; nullable." },
      { name: "ServiceLevelAgreementStatus", type: "Enum", note: "Enum SMALogStatus – current SLA status of the order." },
      { name: "ServicePostalAddress", type: "Int64", fkTarget: "LogisticsPostalAddress.RecId", note: "FK → LogisticsPostalAddress – postal address where the service is performed." },
      { name: "SignOffDateTime", type: "UtcDateTime", note: "UTC timestamp the customer signed off the work." },
      { name: "WorkerPreferredTechnician", type: "Int64", fkTarget: "HcmWorker.RecId", note: "FK → HcmWorker – customer-preferred technician; nullable." },
      { name: "SysRowVersionNumber", type: "Int64", note: "Internal row-version token used for optimistic concurrency." },
    ],
  },

  SMAServiceOrderLine: {
    name: "SMAServiceOrderLine",
    description: "Service order line — individual task or activity on a service order. Each line represents hours worked, an item (spare part) consumed, an expense, or a fee. Posted to the project for billing.",
    module: "Service Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/servicemanagement/worksheetline/smaserviceorderline",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "ServiceOrderId", type: "String", fkTarget: "SMAServiceOrderTable.ServiceOrderId", note: "FK → SMAServiceOrderTable.ServiceOrderId – parent header" },
      { name: "ServiceOrderLineNum", type: "Real", note: "Line sequence number within the order (readonly)" },
      { name: "ProjCategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "FK → ProjCategory – service activity category; drives posting rules" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "FK → InventTable – spare part or material; nullable (only for Item-type lines)" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "FK → InventDim – inventory dimensions (site, warehouse, serial) for the item; nullable" },
      { name: "ServiceObjectRelationId", type: "String", fkTarget: "SMAServiceObjectRelation.ServiceObjectRelationId", note: "FK → SMAServiceObjectRelation – the specific object instance being worked on; nullable" },
      { name: "ActivityId", type: "String", fkTarget: "smmActivities.ActivityNumber", note: "FK → dispatch activity record – links to scheduling/dispatch; readonly, nullable" },
      { name: "DateExecution", type: "Date", note: "Actual date the service was performed; nullable" },
      { name: "Qty", type: "Real", note: "Quantity (hours, units, etc.)" },
      { name: "AgreementId", type: "String", fkTarget: "SMAAgreementTable.AgreementId", note: "Agreement the line comes from; AgreementLineNum gives the line. Empty for an order without agreement" },
      { name: "ProjCurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "FK → Currency – sales currency used for project posting." },
      { name: "ActivityNumber", type: "String", fkTarget: "smmActivities.ActivityNumber", note: "FK → smmActivities – CRM activity created for the line; nullable." },
      { name: "AgreementLineNum", type: "Int", note: "Agreement line number the order line consumes; populated only for agreement-based orders." },
      { name: "CurrencyIdCost", type: "String", fkTarget: "Currency.CurrencyCode", note: "FK → Currency – cost currency of the line." },
      { name: "DateCalculated", type: "Date", note: "Date the line price/qty was last calculated." },
      { name: "DateRangeFrom", type: "Date", note: "First day the work may be done; required" },
      { name: "DateRangeTo", type: "Date", note: "Last day the work may be done; required" },
      { name: "DefaultDimension", type: "Int64", note: "FK → DimensionAttributeValueSet – financial dimensions stamped on the posted line." },
      { name: "Description", type: "String", note: "Free-text order description shown on the order and the dispatch board." },
      { name: "DescriptionService", type: "String", note: "Service description printed on the service report for this line." },
      { name: "InvoiceId", type: "String", note: "Invoice identifier stamped when the line is invoiced." },
      { name: "IsSalesPriceModified", type: "Enum", note: "NoYes – sales price was overridden from the project price." },
      { name: "LedgerDimension", type: "Int64", fkTarget: "DimensionAttributeValueCombination.RecId", note: "FK → DimensionAttributeValueCombination – main account and dimensions for expense posting." },
      { name: "OffsetAccountTypeExpense", type: "Enum", note: "Enum LedgerJournalACType – account type of the offset account for expense lines." },
      { name: "Origin", type: "Enum", note: "Enum SMAServiceOrderOrigin – how the parent order was created." },
      { name: "ProjCostPrice", type: "Real", note: "Cost price per unit for project posting." },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable – project the line posts cost and revenue to." },
      { name: "ProjLinePropertyId", type: "String", fkTarget: "ProjLineProperty.LinePropertyId", note: "FK → ProjLineProperty – line property that drives billable/chargeable handling." },
      { name: "ProjSalesPrice", type: "Real", note: "Sales price per unit for project posting." },
      { name: "ProjTaxGroup", type: "String", fkTarget: "TaxGroupHeading.TaxGroup", note: "FK → TaxGroupHeading – sales tax group for posting." },
      { name: "ProjTaxItemGroup", type: "String", fkTarget: "TaxItemGroupHeading.TaxItemGroup", note: "FK → TaxItemGroupHeading – item sales tax group for posting." },
      { name: "ProjTransId", type: "String", note: "Project transaction id created when the line is posted." },
      { name: "ProjTransTxt", type: "String", note: "Transaction text written on the project transaction." },
      { name: "ServiceObjectId", type: "String", fkTarget: "SMAServiceObjectTable.ServiceObjectId", note: "FK → SMAServiceObjectTable – service object worked on; nullable." },
      { name: "ServiceOrderStatus", type: "Enum", note: "Created, posted or canceled. Invoicing is followed on the project, not here" },
      { name: "ServiceTaskId", type: "String", note: "FK → SMAServiceTask – work task classification for the line; nullable." },
      { name: "ServiceTimeEndBefore", type: "Time", note: "Latest time of day the work must finish; nullable." },
      { name: "ServiceTimeStartAfter", type: "Time", note: "Earliest time of day the work may start; nullable." },
      { name: "SignOff", type: "Enum", note: "NoYes – the line has been signed off (customer sign-off or automatic on posting)." },
      { name: "TaxGroupExpense", type: "String", note: "Sales tax group for an expense line" },
      { name: "TaxItemGroupExpense", type: "String", fkTarget: "TaxItemGroupHeading.TaxItemGroup", note: "FK → TaxItemGroupHeading – item sales tax group used for expense-type lines." },
      { name: "TimeSheetEndTime", type: "Time", note: "Time of day the technician finished the work; feeds hour-journal posting." },
      { name: "TimeSheetStartTime", type: "Time", note: "Time of day the technician started the work; feeds hour-journal posting." },
      { name: "TransactionType", type: "Enum", note: "Enum SMATransactionType – line type: hour, item, expense, or fee." },
      { name: "Unit", type: "String", note: "FK → UnitOfMeasure – unit of measure for Qty." },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "FK → HcmWorker – worker assigned to the dispatch team." },
      { name: "PackedExtensions", type: "Container", note: "Serialized SysExtension payload for line extensions; not a business field." },
      { name: "AssessableValue_IN", type: "Real", note: "India GST – assessable value of the line used as the tax base." },
      { name: "CompanyLocation_IN", type: "Int64", note: "India GST – location (address record) of the company for place-of-supply determination." },
      { name: "CustomerLocation_IN", type: "Int64", note: "India GST – location (address record) of the customer for place-of-supply determination." },
      { name: "CustomerTaxInformation_IN", type: "Int64", note: "India GST – customer tax registration record used on the tax document." },
      { name: "CustomsTariffCodeTable_IN", type: "Int64", note: "India – customs tariff code applied to the line." },
      { name: "DirectSettlement_IN", type: "Enum", note: "Enum – India direct-settlement flag for the excise invoice." },
      { name: "DSA_IN", type: "Enum", note: "NoYes – India dealer-sales-account flag." },
      { name: "ExciseRecordType_IN", type: "Enum", note: "Enum – India excise record type for the line." },
      { name: "ExciseTariffCodes_IN", type: "Int64", note: "India – excise tariff code record for the line." },
      { name: "ExciseType_IN", type: "Enum", note: "Enum – India excise type (manufacture or trading)." },
      { name: "Exempt_IN", type: "Enum", note: "NoYesId – line is exempt from India GST." },
      { name: "HSNCodeTable_IN", type: "Int64", note: "India GST – HSN/SAC code record for the line." },
      { name: "ITCCategory_IN", type: "Enum", note: "Enum – India input-tax-credit category for the line." },
      { name: "MaximumRetailPrice_IN", type: "Real", note: "India GST – maximum retail price printed on the package." },
      { name: "PostalAddress_IN", type: "Int64", note: "India GST – postal address record used for the tax document." },
      { name: "SalesTaxFormTypes_IN", type: "Int64", note: "India – sales tax form type attached to the line." },
      { name: "ServiceAccountingCodeTable_IN", type: "Int64", note: "India GST – service accounting code (SAC) record for the line." },
      { name: "ServiceCodeTable_IN", type: "Int64", note: "India – service code record for the line." },
      { name: "TaxInventVATCommodityCodeId_IN", type: "String", note: "India – VAT commodity code for the item on the line." },
      { name: "TCSGroup_IN", type: "String", note: "India – tax-collected-at-source group applied to the line." },
      { name: "TDSGroup_IN", type: "String", note: "India – tax-deducted-at-source group applied to the line." },
      { name: "VendorLocation_IN", type: "Int64", note: "India GST – vendor location record used when the line originates from an external vendor." },
      { name: "VendorTaxInformation_IN", type: "Int64", note: "India GST – vendor tax registration record used on the tax document." },
      { name: "WarehouseLocation_IN", type: "Int64", note: "India GST – warehouse location record for the line." },
    ],
  },

  SMAServiceObjectTable: {
    name: "SMAServiceObjectTable",
    description: "Service object — the physical equipment, asset, or item that is being serviced (e.g., elevator, boiler, machine). Identified by a service object ID and optionally linked to a specific inventory item instance via InventDim (serial/batch).",
    module: "Service Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/servicemanagement/main/smaserviceobjecttable",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "ServiceObjectId", type: "String", note: "Natural key – human-readable object identifier" },
      { name: "Description", type: "String", note: "Text description of the service object; nullable" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "FK → InventTable – product type/model of the asset; nullable" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "FK → InventDim – identifies a specific serialized/batched unit; nullable" },
      { name: "ServiceObjectGroup", type: "String", fkTarget: "SMAServiceObjectGroup.ServiceObjectGroup", note: "FK → SMAServiceObjectGroup – object classification group" },
      { name: "TemplateBOMId", type: "String", note: "FK → SMATemplateBOMTable – template bill of materials for the object; nullable" },
    ],
  },

  SMAServiceObjectRelation: {
    name: "SMAServiceObjectRelation",
    description: "Service object relation — associative record linking a specific service object instance (SMAServiceObjectTable) to a service agreement line, service order, or service order line. RelTableId + RelKeyId determine which document the object is attached to.",
    module: "Service Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/servicemanagement/main/smaserviceobjectrelation",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "ServiceObjectRelationId", type: "String", note: "Id of the relation; agreement and order lines use it to point to the object" },
      { name: "ServiceObjectId", type: "String", fkTarget: "SMAServiceObjectTable.ServiceObjectId", note: "FK → SMAServiceObjectTable.ServiceObjectId – the object being related" },
      { name: "RelTableId", type: "Int", note: "AOS table ID of the related document (discriminator for polymorphic FK)" },
      { name: "RelKeyId", type: "String", note: "Natural key of the related document (agreement ID or service order ID)" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "FK → InventDim – serial/batch dimension for the object instance; nullable" },
      { name: "TemplateBOMId", type: "String", note: "FK → SMATemplateBOMTable – may override the object's default template; nullable" },
      { name: "SalesId", type: "String", fkTarget: "SalesTable.SalesId", note: "FK → SalesTable – if object originated from a sales order; readonly, nullable" },
      { name: "ServiceObjectRef", type: "String", note: "Free-text reference for the object as the customer knows it (tag, serial, location); another table can be the owner instead, discriminated by RelTableId." },
    ],
  },

  WrkCtrTable: {
    name: "WrkCtrTable",
    description: "One resource: a machine, tool, person, location or vendor that production can plan. A person links to HcmWorker.",
    module: "Supply Chain / Production Control / Service Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/salesandmarketing/main/wrkctrtable",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "Name", type: "String", note: "Display name of the resource or work center; nullable" },
      { name: "IsIndividualResource", type: "Enum", note: "NoYes – 1 = individual person resource (technician), 0 = machine or group" },
      { name: "Capacity", type: "Real", note: "Available capacity amount per period; nullable" },
      { name: "EffectivityPct", type: "Real", note: "Efficiency percentage (e.g., 90 = 90% productive); nullable" },
      { name: "ProcessCategoryId", type: "String", fkTarget: "RouteCostCategory.CostCategoryId", note: "FK → RouteCostCategory – cost category for processing time; nullable" },
      { name: "SetUpCategoryId", type: "String", fkTarget: "RouteCostCategory.CostCategoryId", note: "FK → RouteCostCategory – cost category for setup time; nullable" },
      { name: "Exclusive", type: "Enum", note: "Exclusive scheduling flag – prevents double-booking; nullable" },
    ],
  },

  SMASubscriptionTable: {
    name: "SMASubscriptionTable",
    description: "A subscription of a customer on a project. The job Create subscription fee writes its fees to ProjRevenueTrans.",
    module: "Service Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/servicemanagement/main/smasubscriptiontable",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "SubscriptionId", type: "String", note: "Natural key – human-readable subscription identifier" },
      { name: "Name", type: "String", note: "Subscription description; nullable" },
      { name: "Active", type: "Enum", note: "NoYes – active flag; nullable" },
      { name: "BasePrice", type: "Real", note: "Base price per period; nullable" },
      { name: "CurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "FK → Currency – billing currency" },
      { name: "GroupId", type: "String", fkTarget: "SMASubscriptionGroup.GroupId", note: "FK → SMASubscriptionGroup – defines invoicing period and accrual settings" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable – subscription revenue posted to this project" },
      { name: "ProjCategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "FK → ProjCategory – fee category for subscription revenue posting" },
      { name: "StartDate", type: "Date", note: "Subscription start date (readonly, computed); nullable" },
      { name: "LatestEnddate", type: "Date", note: "Latest computed end date of all fee transactions (readonly); nullable" },
      { name: "SubscriptionIndex", type: "Real", note: "Index that orders subscriptions inside a subscription group." },
      { name: "TaxInformation_IN", type: "Int64", note: "India GST – tax registration record used when invoicing the subscription fee." },
    ],
  },

  // ── PTP tables ──────────────────────────────
  ReqTrans: {
    name: "ReqTrans",
    description: "One demand or supply line in a master plan: on-hand stock, a sales order, a forecast, an open purchase order or a planned order. RefType says which.",
    module: "SupplyChain / MasterPlanning / Transaction",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/masterplanning/transaction/reqtrans",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "ItemId", type: "String", note: "" },
      { name: "PlanVersion", type: "Int64", fkTarget: "ReqPlanVersion.RecId", note: "" },
      { name: "ReqDate", type: "Date", note: "" },
      { name: "Qty", type: "Real", note: "Quantity of this demand or supply line; demand is negative" },
      { name: "ActionType", type: "Enum", note: "" },
      { name: "ActionDate", type: "Date", note: "" },
      { name: "FuturesDays", type: "Int", note: "" },
      { name: "ItemBomId", type: "String", fkTarget: "BOMTable.BOMId", note: "" },
      { name: "ItemRouteId", type: "String", fkTarget: "RouteTable.RouteId", note: "" },
      { name: "CovInventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "" },
      { name: "OpenStatus", type: "Enum", note: "" },
      { name: "ActionDays", type: "Int", note: "" },
      { name: "Level", type: "Int", note: "" },
    ],
  },

  ReqPlanSched: {
    name: "ReqPlanSched",
    description: "Master plan schedule definition — each record configures one named master plan (scheduling method, time fences, margins, etc.). A plan run reads this record and generates ReqTrans rows. CDM display name: 'Master plan setup'.",
    module: "SupplyChain / MasterPlanning / Group",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/masterplanning/group/reqplansched",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "ReqPlanIdSched", type: "String", note: "" },
      { name: "Name", type: "String", note: "" },
      { name: "CovSchedMethod", type: "Enum", note: "" },
      { name: "TimeFenceAction", type: "Int", note: "" },
      { name: "FuturesSched", type: "Enum", note: "" },
      { name: "IncludeRequisitions", type: "Enum", note: "" },
      { name: "IncludePlannedIntercompanyDemand", type: "Enum", note: "" },
      { name: "IssueMargin", type: "Int", note: "" },
      { name: "ReceiptMargin", type: "Int", note: "" },
      { name: "OrderingMargin", type: "Int", note: "" },
      { name: "BottleneckScheduling", type: "Enum", note: "" },
    ],
  },

  ReqPO: {
    name: "ReqPO",
    description: "A planned order from master planning: purchase, production, transfer or kanban. Firming turns it into a real order.",
    module: "Master Planning",
    docsUrl: "https://learn.microsoft.com/en-us/dynamics365/supply-chain/master-planning/planning-optimization/planned-order-firming",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item to be purchased" },
      { name: "ReqDate", type: "Date", note: "Required receipt date (demand date) driving the planned order" },
      { name: "Qty", type: "Real", note: "Planned quantity in the inventory unit. PurchQty has the quantity in the purchase unit" },
      { name: "VendId", type: "String", fkTarget: "VendTable.AccountNum", note: "Preferred vendor for the planned purchase order." },
      { name: "PlanVersion", type: "Int64", fkTarget: "ReqPlanVersion.RecId", note: "FK to the plan version this planned order belongs to" },
      { name: "ReqPOStatus", type: "Enum", note: "Where the planner is with it: unprocessed, completed or approved" },
    ],
  },

  ReqItemTable: {
    name: "ReqItemTable",
    description: "Item coverage settings per item (master planning): coverage group, coverage time fence, minimum and maximum on-hand quantities, and related planning parameters. Not a transaction table.",
    module: "Master Planning / Production Control",
    docsUrl: "https://learn.microsoft.com/en-us/dynamics365/supply-chain/master-planning/demand-forecasting-setup",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item the coverage settings apply to." },
      { name: "ReqGroupId", type: "String", fkTarget: "ReqGroup.ReqGroupId", note: "Coverage group for the item." },
      { name: "CovTimeFence", type: "Int", note: "Coverage time fence in days (named TimeFenceCoverage in AOT)." },
      { name: "MinInventOnhand", type: "Real", note: "Minimum on-hand quantity (reorder point)." },
      { name: "MaxInventOnhand", type: "Real", note: "Maximum on-hand quantity." },
    ],
  },

  BOMTable: {
    name: "BOMTable",
    description: "Bill of materials header — defines a named BOM that lists component materials. A BOM must be approved and linked to items via BOMVersion before it can be used in production. CDM display name: 'Bills of materials'.",
    module: "SupplyChain / ProductInformationManagement / Main",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productinformationmanagement/main/bomtable",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "BOMId", type: "String", note: "" },
      { name: "Name", type: "String", note: "" },
      { name: "Approved", type: "Enum", note: "" },
      { name: "Approver", type: "Int64", fkTarget: "HcmWorker.RecId", note: "" },
      { name: "CheckBOM", type: "Enum", note: "" },
      { name: "ItemGroupId", type: "String", fkTarget: "InventItemGroup.ItemGroupId", note: "" },
      { name: "SiteId", type: "String", note: "" },
      { name: "PmfBOMFormula", type: "Enum", note: "" },
    ],
  },

  BOMVersion: {
    name: "BOMVersion",
    description: "BOM version — links a finished/semi-finished item (InventTable) to a BOM header (BOMTable) with a date-effective, site-specific, quantity-range activation record. Only the active approved version is used during production order creation and cost calculation. CDM display name: 'BOM versions'.",
    module: "SupplyChain / ProductInformationManagement / Main",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productinformationmanagement/main/bomversion",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "BOMId", type: "String", fkTarget: "BOMTable.BOMId", note: "" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "" },
      { name: "Active", type: "Enum", note: "" },
      { name: "Approved", type: "Enum", note: "" },
      { name: "FromDate", type: "Date", note: "" },
      { name: "ToDate", type: "Date", note: "" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "" },
    ],
  },

  RouteTable: {
    name: "RouteTable",
    description: "Production route header — defines a named route that groups a sequence of operations. Route versions (RouteVersion) link items to routes; RouteOpr records define each operation's properties within a route. CDM display name: 'Routes'.",
    module: "SupplyChain / ProductionControl / Main",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/main/routetable",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "RouteId", type: "String", note: "" },
      { name: "Name", type: "String", note: "" },
      { name: "Approved", type: "Enum", note: "" },
      { name: "Approver", type: "Int64", fkTarget: "HcmWorker.RecId", note: "" },
      { name: "CheckRoute", type: "Enum", note: "" },
      { name: "ItemGroupId", type: "String", fkTarget: "InventItemGroup.ItemGroupId", note: "" },
    ],
  },

  RouteOpr: {
    name: "RouteOpr",
    description: "Operation relation — stores the operational properties (times, cost categories, work center assignments) for an operation (RouteOprTable) as it appears within a specific route (RouteTable) or for a specific item. Supports three relation scopes: All routes, Specific route, Specific item+route. CDM display name: 'Operation relation'.",
    module: "SupplyChain / ProductionControl / Main",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/main/routeopr",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "OprId", type: "String", note: "" },
      { name: "RouteCode", type: "Enum", note: "" },
      { name: "RouteRelation", type: "String", note: "" },
      { name: "ItemCode", type: "Enum", note: "" },
      { name: "ItemRelation", type: "String", note: "" },
      { name: "SetupTime", type: "Real", note: "" },
      { name: "ProcessTime", type: "Real", note: "" },
      { name: "ProcessPerQty", type: "Real", note: "" },
      { name: "SetUpCategoryId", type: "String", fkTarget: "RouteCostCategory.CostCategoryId", note: "" },
      { name: "ProcessCategoryId", type: "String", fkTarget: "RouteCostCategory.CostCategoryId", note: "" },
      { name: "RouteGroupId", type: "String", note: "" },
      { name: "QueueTimeBefore", type: "Real", note: "" },
      { name: "QueueTimeAfter", type: "Real", note: "" },
    ],
  },

  ProdTable: {
    name: "ProdTable",
    description: "A production order: what to make, how many and when. It is used for discrete, process and vendor production (ProdType).",
    module: "SupplyChain / ProductionControl / WorksheetHeader",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/worksheetheader/prodtable",
    fields: [
      { name: "ProdId", type: "String", note: "" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "" },
      { name: "BOMId", type: "String", fkTarget: "BOMTable.BOMId", note: "" },
      { name: "BOMDate", type: "Date", note: "" },
      { name: "DlvDate", type: "Date", note: "" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "" },
      { name: "Name", type: "String", note: "" },
      { name: "ProdStatus", type: "Enum", note: "" },
      { name: "ProdGroupId", type: "String", note: "" },
      { name: "ProdType", type: "Enum", note: "" },
      { name: "QtySched", type: "Real", note: "" },
      { name: "FinishedDate", type: "Date", note: "" },
    ],
  },

  ProdBOM: {
    name: "ProdBOM",
    description: "Production BOM line — component material requirements for a specific production order. Derived from the BOM version at order creation; each line represents one component (item) to be consumed. CDM display name: 'Production BOM'.",
    module: "SupplyChain / ProductionControl / WorksheetLine",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/worksheetline/prodbom",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "ProdId", type: "String", note: "" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "" },
      { name: "BOMId", type: "String", fkTarget: "BOMTable.BOMId", note: "" },
      { name: "BOMConsump", type: "Enum", note: "" },
      { name: "BOMQty", type: "Real", note: "Quantity of the component for the number of products in BOMQtySerie" },
      { name: "QtyBOMCalc", type: "Real", note: "Calculated quantity for this component in the BOM calculation." },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "" },
      { name: "LineNum", type: "Real", note: "" },
    ],
  },

  ProdRoute: {
    name: "ProdRoute",
    description: "Production route line — the operations to be performed for a specific production order. Derived from the route version at order creation. Tracks scheduled and actual times per operation. CDM display name: 'Production route'.",
    module: "SupplyChain / ProductionControl / WorksheetLine",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/worksheetline/prodroute",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "ProdId", type: "String", fkTarget: "ProdTable.ProdId", note: "" },
      { name: "OprNum", type: "Int", note: "" },
      { name: "WrkCtrIdCost", type: "String", fkTarget: "WrkCtrTable.WrkCtrId", note: "Work center used for cost calculations of the operation." },
      { name: "SetUpCategoryId", type: "String", fkTarget: "RouteCostCategory.CostCategoryId", note: "" },
      { name: "CalcSetUp", type: "Real", note: "" },
      { name: "CalcProc", type: "Real", note: "" },
      { name: "CalcQty", type: "Real", note: "" },
      { name: "ErrorPct", type: "Real", note: "" },
      { name: "ExecutedProcess", type: "Real", note: "" },
    ],
  },

  ProdJournalTable: {
    name: "ProdJournalTable",
    description: "Production journal header — represents one unposted or posted journal for a production order. Journal types include picking list (BOM consumption), route card (operation time), and report-as-finished (RAF). CDM display name: 'Production journal table'.",
    module: "SupplyChain / ProductionControl / WorksheetHeader",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/worksheetheader/prodjournaltable",
    fields: [
      { name: "JournalId", type: "String", note: "" },
      { name: "JournalNameId", type: "String", note: "" },
      { name: "Description", type: "String", note: "" },
      { name: "ProdId", type: "String", fkTarget: "ProdTable.ProdId", note: "" },
      { name: "Posted", type: "Enum", note: "" },
      { name: "DrawNegative", type: "Enum", note: "" },
      { name: "JournalNameIdPickList", type: "String", note: "" },
      { name: "JournalNameIdReportFinish", type: "String", note: "" },
      { name: "AutoReportFinished", type: "Enum", note: "" },
      { name: "EndJob", type: "Enum", note: "" },
    ],
  },

  ProdJournalBOM: {
    name: "ProdJournalBOM",
    description: "BOM journal (picking list) transaction line — the consumption side of a production order. One line per component drawn from inventory, recording the proposal, the actual consumption (InventConsump → BOMConsump), and scrap (BOMScrap) in both inventory and BOM units. CDM display name: 'BOM journal transactions'. Sibling subtypes: ProdJournalProd (report as finished) and ProdJournalRoute (route card).",
    module: "SupplyChain / ProductionControl / WorksheetLine",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/worksheetline/prodjournalbom",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key; the row identity used by the journal's line sequence" },
      { name: "JournalId", type: "String", fkTarget: "ProdJournalTable.JournalId", note: "The picking list journal this line belongs to. Finished goods are on ProdJournalProd" },
      { name: "LineNum", type: "Real", note: "Line sequence within the journal; pairs with JournalError.LineNum for validation errors" },
      { name: "ProdId", type: "String", fkTarget: "ProdTable.ProdId", note: "FK to the production order consuming the component" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Component (ingredient) item being consumed — mandatory" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.InventDimId", note: "Inventory dimensions (site/warehouse/location/batch) the component is picked from" },
      { name: "InventTransId", type: "String", fkTarget: "ProdBOM.InventTransId", note: "Id of the inventory transactions of this component; it matches ProdBOM.InventTransId" },
      { name: "InventTransChildRefId", type: "String", note: "Child reference id for the InventTrans records created by posting this line" },
      { name: "InventTransChildType", type: "Enum", note: "Child transaction type that qualifies InventTransChildRefId" },
      { name: "OprNum", type: "Int", note: "Route operation the component is consumed at, for operation-level backflushing" },
      { name: "BOMUnitId", type: "String", fkTarget: "UnitOfMeasure.Symbol", note: "Unit of measure in which the BOM quantities are expressed — mandatory" },
      { name: "InventProposal", type: "Real", note: "System-proposed consumption in inventory units, calculated from the BOM line and production quantity" },
      { name: "InventConsump", type: "Real", note: "Actual inventory quantity consumed; differs from the proposal when the picker overrides or backflushes" },
      { name: "BOMProposal", type: "Real", note: "System-proposed consumption in BOM units (proposal × unit conversion)" },
      { name: "BOMConsump", type: "Real", note: "Actual consumption in BOM units — the quantity that costs the production order" },
      { name: "BOMScrap", type: "Real", note: "Scrap quantity in BOM units, recorded on top of the consumed quantity" },
      { name: "PdsCWInventProposal", type: "Real", note: "Catch-weight proposal — process-manufacturing catch weight on the proposed quantity" },
      { name: "PdsCWInventConsump", type: "Real", note: "Catch-weight actual consumption for process-manufacturing items" },
      { name: "EndConsump", type: "Enum", note: "NoYes — flags the final consumption line for the component when reporting the last operation as finished" },
      { name: "ErrorCause", type: "Enum", note: "ProdErrorCause — classifies why the reported consumption/RAF quantity was wrong" },
      { name: "InventReturnFlag", type: "Enum", note: "NoYes — the line is a return (negative consumption) rather than an issue" },
      { name: "InventControlProposal", type: "Enum", note: "NoYes — consume the full quantity regardless of the on-hand (inventory control) proposal" },
      { name: "Position", type: "String", note: "BOMPosition — numbered position of the component on the BOM, used for assembly/scrap reporting" },
      { name: "MatchId", type: "String", note: "Match id tying this line to the as-built BOM lot association (traceability)" },
      { name: "ActivityNumber", type: "String", fkTarget: "smmActivities.ActivityNumber", note: "Project activity the consumption is booked to" },
      { name: "DefaultDimension", type: "Int64", fkTarget: "DimensionAttributeValueSet.RecId", note: "Financial dimension value set posted with the consumption" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the production consumption is charged to" },
      { name: "ProjCategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "Project category for the consumption cost line" },
      { name: "ProjLinePropertyId", type: "String", fkTarget: "ProjLineProperty.LinePropertyId", note: "Project line property (chargeable / non-chargeable) for the consumption" },
      { name: "ProjTransId", type: "String", fkTarget: "ProjItemTrans.ProjTransId", note: "FK to the project item transaction created when the consumption posts" },
      { name: "ProjCostAmount", type: "Real", note: "Cost amount for the project consumption line" },
      { name: "ProjCostPrice", type: "Real", note: "Cost price per unit used for the project consumption line" },
      { name: "ProjSalesPrice", type: "Real", note: "Sales price per unit when the consumption is billed to the project customer" },
      { name: "ProjSalesCurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of ProjSalesPrice" },
      { name: "ProjTaxGroupId", type: "String", fkTarget: "TaxGroupHeading.TaxGroup", note: "Sales tax group for the project consumption line" },
      { name: "ProjTaxItemGroupId", type: "String", fkTarget: "TaxItemGroupHeading.TaxItemGroup", note: "Item sales tax group for the project consumption line" },
      { name: "Voucher", type: "String", note: "Ledger voucher generated when the journal posts" },
      { name: "TransDate", type: "Date", note: "Posting date of the journal line — mandatory, drives the inventory and ledger period" },
      { name: "FinTag", type: "Int64", fkTarget: "FinTag.RecId", note: "Financial tag used for ledger dimension derivation" },
      { name: "PackedExtensions", type: "Container", note: "Serialized SysExtension payload for extensible fields added by extensions" },
      { name: "StornoPhysical_RU", type: "Enum", note: "NoYes — Russia-only storno (reversal) flag for physical postings" },
    ],
  },

  ProdJournalProd: {
    name: "ProdJournalProd",
    description: "Report-as-finished (RAF) production journal line — one line of a production journal that posts finished goods (QtyGood) and error/scrap quantities (QtyError) from a production order. Physically the table behind 'Production journal transactions'; sibling journal subtypes are ProdJournalBOM (picking list) and ProdJournalRoute (route card).",
    module: "SupplyChain / ProductionControl / WorksheetLine",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/worksheetline/prodjournalprod",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key; referenced by PdsBatchAttributesInput.RefRecId for batch attribute input on RAF lines" },
      { name: "JournalId", type: "String", fkTarget: "ProdJournalTable", note: "FK to the production journal header (ProdJournalTable.JournalId)" },
      { name: "ProdId", type: "String", fkTarget: "ProdTable", note: "FK to the production order being reported as finished" },
      { name: "ItemId", type: "String", fkTarget: "InventTable", note: "Finished item being reported; must match the production order's finished product" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim", note: "Inventory dimensions (site/warehouse/batch) for the finished quantity" },
      { name: "InventTransId", type: "String", fkTarget: "InventTransOrigin", note: "Inventory transaction origin linking this RAF line to its inventory movements" },
      { name: "LineNum", type: "Real", note: "Line sequence within the journal; pairs with JournalError.LineNum for validation errors" },
      { name: "ProdPickListJournalId", type: "String", fkTarget: "ProdJournalTable", note: "FK back to the picking-list journal header (ProdJournalTable.JournalId) for the BOM consumption that accompanies RAF" },
      { name: "ReleaseKindId_RU", type: "String", fkTarget: "ProdReleaseKindTable_RU", note: "Russia-specific release kind (per-release posting) — empty outside RU localization" },
    ],
  },

  ProdRouteJob: {
    name: "ProdRouteJob",
    description: "Scheduled production job — each operation on a production order is broken into one or more jobs (setup, process, queue, transport) during job scheduling. Stores scheduled start/end date-times and execution status. CDM display name: 'Route jobs'.",
    module: "SupplyChain / ProductionControl / WorksheetLine",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/worksheetline/prodroutejob",
    fields: [
      { name: "JobId", type: "String", note: "" },
      { name: "ProdId", type: "String", fkTarget: "ProdTable.ProdId", note: "" },
      { name: "OprNum", type: "Int", note: "" },
      { name: "WrkCtrId", type: "String", fkTarget: "WrkCtrTable.WrkCtrId", note: "" },
      { name: "JobType", type: "Enum", note: "" },
      { name: "JobStatus", type: "Enum", note: "" },
      { name: "FromDate", type: "Date", note: "" },
      { name: "FromTime", type: "Time", note: "" },
      { name: "CalcTimeHours", type: "Real", note: "" },
      { name: "ExecutedPct", type: "Real", note: "" },
      { name: "JobFinished", type: "Enum", note: "" },
    ],
  },

  ProdCalcTrans: {
    name: "ProdCalcTrans",
    description: "Production cost calculation transaction — stores the itemized cost estimate or actual cost lines for a production order, broken down by cost component (material, operation, overhead). Generated during Estimate and Costing steps. CDM display name: 'Calculation'.",
    module: "SupplyChain / ProductionControl / Transaction",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/transaction/prodcalctrans",
    fields: [
      { name: "RecId", type: "Int64", note: "" },
      { name: "CollectRefProdId", type: "String", note: "" },
      { name: "CalcType", type: "Enum", note: "" },
      { name: "CostAmount", type: "Real", note: "" },
      { name: "CostGroupId", type: "String", note: "" },
      { name: "ConsumpConstant", type: "Real", note: "" },
      { name: "ConsumpVariable", type: "Real", note: "" },
      { name: "OprId", type: "String", fkTarget: "RouteOprTable.OprId", note: "" },
      { name: "OprNum", type: "Int", note: "" },
      { name: "Qty", type: "Real", note: "" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "" },
    ],
  },

  // ── PROJ tables ──────────────────────────────
  ProjTable: {
    name: "ProjTable",
    description: "Master project record — the header for all project transactions, forecasts, and billing. Every posted transaction references ProjId. In D365FO, 'project' is the operational unit that drives cost, revenue, and WIP.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/main/projtable",
    fields: [
      { name: "ProjId", type: "String", note: "Natural key — unique project identifier within company" },
      { name: "Name", type: "String", note: "Descriptive project name" },
      { name: "ProjGroupId", type: "String", fkTarget: "ProjGroup.ProjGroupId", note: "FK → ProjGroup; drives all GL posting behaviour" },
      { name: "ProjInvoiceProjId", type: "String", fkTarget: "ProjInvoiceTable.ProjInvoiceProjId", note: "FK → ProjInvoiceTable (billing contract); projects billed under the same invoice project share one contract" },
      { name: "WorkerResponsible", type: "Int64", fkTarget: "HcmWorker.RecId", note: "FK → HcmWorker; project manager responsible for delivery" },
      { name: "Status", type: "Enum", note: "Project stage: created, estimated, scheduled, in process or completed, plus three stages a company can name itself" },
      { name: "StartDate", type: "Date", note: "Planned project start date" },
      { name: "EndDate", type: "Date", note: "Planned project end / completion date" },
    ],
  },

  ProjGroup: {
    name: "ProjGroup",
    description: "Project group — a configuration master that determines how transactions are posted to the general ledger (P&L vs WIP balance sheet), revenue accrual method, and matching principle for fixed-price projects.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/group/projgroup",
    fields: [
      { name: "ProjGroupId", type: "String", note: "Natural key — project group identifier" },
      { name: "Name", type: "String", note: "Display name for the group" },
      { name: "LedgerPosting", type: "Enum", note: "Whether posting accounts are looked up by project group first or by category first" },
      { name: "MatchingPrincip", type: "Enum", note: "How revenue is matched with cost in revenue recognition: sales value, production plus profit, or no matching" },
      { name: "EmplTransCost", type: "Enum", note: "Where the cost of hours goes: balance sheet (work in process), profit and loss, deferred, or not posted" },
      { name: "CostTransTurnover", type: "Enum", note: "Flag: accrue revenue on expense transactions" },
      { name: "RevenueTransTurnover", type: "Enum", note: "Flag: accrue revenue on fee/revenue transactions" },
      { name: "AccruedCostCategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "FK → ProjCategory; default category for accrued-loss adjustments" },
    ],
  },

  ProjFundingSource: {
    name: "ProjFundingSource",
    description: "Who pays for a project contract: a customer, a grant or the own organization. Limits and shares are set in the funding rules, not here.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/main/projfundingsource",
    fields: [
      { name: "FundingSourceId", type: "String", note: "Natural key — funding source identifier within the contract" },
      { name: "ContractId", type: "String", fkTarget: "ProjInvoiceTable.ProjInvoiceProjId", note: "FK → ProjInvoiceTable.ProjInvoiceProjId (the billing contract)" },
      { name: "CustAccount", type: "String", fkTarget: "CustTable.AccountNum", note: "FK → CustTable; customer account if FundingType = Customer" },
      { name: "FundingType", type: "Enum", note: "Customer, organization, grant, or on-hold for amounts nobody pays yet" },
      { name: "Party", type: "Int64", note: "FK → DirPartyTable; generic party link for non-customer funders" },
      { name: "PaymentTermsId", type: "String", fkTarget: "PaymTerm.PaymTermId", note: "Payment terms applied to this funding source's invoices" },
      { name: "PostingProfile", type: "String", note: "Customer posting profile override for this funding source" },
    ],
  },

  ProjPlanVersion: {
    name: "ProjPlanVersion",
    description: "Project WBS task hierarchy containing task identifiers, schedule, effort, cost and revenue estimates, and task status.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ActivityTaskTimeType", type: "Enum", note: "Current status of the activity task: not started, in progress, completed, waiting, or deferred" },
      { name: "EndNode", type: "Enum", note: "Whether this WBS task is an end node in the hierarchy" },
      { name: "HierarchyId", type: "String", note: "Identifier of the WBS hierarchy tree that owns this task" },
      { name: "HierarchyLevel", type: "Int", note: "Level of this task within the WBS hierarchy" },
      { name: "HierarchyTaskId", type: "Int64", note: "Identifier of the task within the WBS hierarchy" },
      { name: "HierarchyTreeTableRefRecId", type: "Int64", note: "Reference to the hierarchy tree record for this task" },
      { name: "IsCategoryMandatory", type: "Enum", note: "Whether the task only accepts transactions of its own category" },
      { name: "IsTaskClosed", type: "Enum", note: "Whether the WBS task is closed" },
      { name: "IsTaskMandatory", type: "Enum", note: "Whether the WBS task is mandatory" },
      { name: "MSPID", type: "Guid", note: "Microsoft Project identifier of the WBS task" },
      { name: "NumberOfResources", type: "Real", note: "Number of resources assigned to the WBS task" },
      { name: "ParentHierarchyTaskId", type: "Int64", note: "Identifier of the parent task in the WBS hierarchy" },
      { name: "PathId", type: "String", note: "WBS id of the task, such as 1.2.3: its place in the tree" },
      { name: "ResourceCategory", type: "Int64", note: "Role of the resource that the task needs" },
      { name: "TaskAssignedHours", type: "Real", note: "Hours assigned to the task" },
      { name: "TaskCategory", type: "String", note: "Project category assigned to the task for cost and revenue" },
      { name: "TaskCostAtComplete", type: "Real", note: "Total estimated cost of the task at completion" },
      { name: "TaskDuration", type: "Real", note: "Planned duration of the task in days" },
      { name: "TaskEffort", type: "Real", note: "Total effort planned for the task in hours" },
      { name: "TaskEffortAtComplete", type: "Real", note: "Estimated total effort for the task at completion, in hours" },
      { name: "TaskEffortToComplete", type: "Real", note: "Remaining effort needed to complete the task, in hours" },
      { name: "TaskFinishDate", type: "Date", note: "Scheduled finish date of the task" },
      { name: "TaskName", type: "String", note: "Name of the WBS task" },
      { name: "TaskPriority", type: "Enum", note: "Priority of the task: low, normal, or high" },
      { name: "TaskProjectedCost", type: "Real", note: "Projected cost of the task in accounting currency" },
      { name: "TaskProjectedEndDate", type: "Date", note: "Projected end date of the task" },
      { name: "TaskProjectedRevenue", type: "Real", note: "Projected revenue of the task in accounting currency" },
      { name: "TaskSchedulingStatus", type: "Enum", note: "How far the task is staffed: not, partly or fully, or fully with a conflict" },
      { name: "TaskSiblingNumber", type: "Real", note: "Sequence number of the task among its siblings" },
      { name: "TaskStartDate", type: "Date", note: "Scheduled start date of the task" },
      { name: "TaskStatus", type: "Enum", note: "Status of the task: not started, in progress, completed, waiting, or deferred" },
      { name: "UserMemo", type: "String", note: "Free-text memo entered by the user for the task" },
    ],
  },

  ProjPlanVersionDetail: {
    name: "ProjPlanVersionDetail",
    description: "Project WBS plan-version detail linking project and hierarchy identifiers to a plan version.",
    module: "Project Management and Accounting",
    fields: [
      { name: "Description", type: "String", note: "Description of the plan version" },
      { name: "HierarchyId", type: "String", note: "Identifier of the WBS hierarchy for this plan version" },
      { name: "IsActiveBaseline", type: "Enum", note: "Whether this plan version is the active baseline" },
      { name: "IsBaseline", type: "Enum", note: "Whether this plan version is a baseline" },
      { name: "IsTemplate", type: "Enum", note: "Whether this plan version is a template" },
      { name: "ProjId", type: "String", note: "Identifier of the project this plan version belongs to" },
      { name: "VersionId", type: "Real", note: "Identifier of the plan version" },
      { name: "VersionName", type: "String", note: "Name of the plan version" },
      { name: "VersionType", type: "Enum", note: "Stage of the plan version: draft, current published, or old published" },
    ],
  },

  ProjLineProperty: {
    name: "ProjLineProperty",
    description: "Project line property setup controlling whether project transactions are billable, invoiced, accrued, or capitalized.",
    module: "Project Management and Accounting",
    fields: [
      { name: "CostMarkup", type: "Real", note: "Percentage added to the cost price of transactions with this line property" },
      { name: "LinePropertyId", type: "String", note: "Identifier of the project line property" },
      { name: "Name", type: "String", note: "Name of the project line property" },
      { name: "NormBillable", type: "Enum", note: "Whether the hours count toward the norm hours for the billable rate" },
      { name: "NormEfficiency", type: "Enum", note: "Whether the hours count toward the norm hours for the efficiency rate" },
      { name: "OnInvoice", type: "Enum", note: "Whether lines with a zero sales price are still printed on the project invoice" },
      { name: "OnQuotation", type: "Enum", note: "Whether lines with a zero sales price are still shown on the project quotation" },
      { name: "SalesMarkup", type: "Real", note: "Percentage added to the sales price of transactions with this line property" },
      { name: "ToBeAccrued", type: "Enum", note: "Whether revenue is accrued for transactions with this line property" },
      { name: "ToBeCapitalize", type: "Enum", note: "Whether transactions with this line property are capitalized" },
      { name: "ToBeInvoiced", type: "Enum", note: "Whether transactions with this line property are chargeable to the customer" },
      { name: "isEfficiency", type: "Enum", note: "Whether this line property classifies hours as efficient hours" },
    ],
  },

  ProjEmplTrans: {
    name: "ProjEmplTrans",
    description: "Posted employee (hour) transaction on a project — the subledger record created when an hour journal is posted. Each row represents one resource's time charged to a project for a given date, category, and line property. Drives cost and optionally accrued revenue.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/transaction/projempltrans",
    fields: [
      { name: "TransId", type: "String", note: "Natural key — unique transaction ID assigned at posting" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable; the project charged" },
      { name: "Worker", type: "Int64", note: "FK → HcmWorker; the employee or contractor who logged the hours" },
      { name: "CategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "FK → ProjCategory; work category (e.g. Development, Consulting)" },
      { name: "TransDate", type: "Date", note: "Date the hours were worked / posted" },
      { name: "TotalCostAmountCur", type: "Real", note: "Total cost amount in transaction currency (hours × cost price)" },
      { name: "TotalSalesAmountCur", type: "Real", note: "Total sales/revenue amount in transaction currency" },
      { name: "VoucherJournal", type: "String", note: "GL voucher number; matches SubledgerVoucherGeneralJournalEntry.Voucher, which resolves to the GeneralJournalEntry header" },
    ],
  },

  ProjItemTrans: {
    name: "ProjItemTrans",
    description: "Posted item (material) transaction on a project — subledger record created when an item journal, packing slip, or purchase invoice is posted against a project. Captures quantity, cost, and optionally sales amount for material consumption.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/transaction/projitemtrans",
    fields: [
      { name: "ProjTransId", type: "String", note: "Natural key — unique transaction ID" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable; project the material was consumed against" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "FK → InventTable; the inventory item consumed" },
      { name: "CategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "FK → ProjCategory; project category for the item line" },
      { name: "TransDate", type: "Date", note: "Date of the material transaction" },
      { name: "Qty", type: "Real", note: "Quantity consumed" },
      { name: "TotalCostAmountCur", type: "Real", note: "Total cost in transaction currency" },
      { name: "TotalSalesAmountCur", type: "Real", note: "Total sales amount in transaction currency (for T&M billing)" },
    ],
  },

  ProjCostTrans: {
    name: "ProjCostTrans",
    description: "Posted expense/cost transaction on a project — subledger record created when an expense journal or fee journal is posted. Represents non-labour direct costs such as travel, accommodation, or subcontractor charges.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/transaction/projcosttrans",
    fields: [
      { name: "TransId", type: "String", note: "Natural key — unique transaction ID" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable; the project charged" },
      { name: "CategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "FK → ProjCategory; expense category (e.g. Travel, Entertainment)" },
      { name: "Worker", type: "Int64", note: "FK → HcmWorker; employee who incurred the expense (nullable)" },
      { name: "TransDate", type: "Date", note: "Date the expense was posted" },
      { name: "TotalCostAmountCur", type: "Real", note: "Total cost in transaction currency" },
      { name: "TotalSalesAmountCur", type: "Real", note: "Billable amount in transaction currency" },
      { name: "VoucherJournal", type: "String", note: "GL voucher number; matches SubledgerVoucherGeneralJournalEntry.Voucher for the posted GL entry" },
    ],
  },

  ProjCategory: {
    name: "ProjCategory",
    description: "Project category — shared lookup that classifies project transactions by type (Hour, Expense, Item, Fee). The combination of category + project group + line property determines which GL accounts are used for cost, WIP, and revenue postings.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/group/projcategory",
    fields: [
      { name: "CategoryId", type: "String", note: "Natural key — category identifier (e.g. 'TRAVEL', 'DEV-HOURS')" },
      { name: "Name", type: "String", note: "Display name of the category" },
      { name: "CategoryGroupId", type: "String", note: "FK → ProjCategoryGroup; groups categories for reporting and posting rules" },
      { name: "CategoryType", type: "Enum", note: "Kind of transaction: revenue (fee) = 1, hour = 2, cost (expense) = 3, item = 4, on-account = 5" },
      { name: "Active", type: "Enum", note: "Flag: 1=Active (available for transaction entry), 0=Inactive" },
      { name: "ProjCategoryEmplOption", type: "Enum", note: "Whether a worker must, may or cannot be linked to the category" },
      { name: "TaxItemGroupId", type: "String", fkTarget: "TaxItemGroupHeading.TaxItemGroup", note: "Default item sales-tax group applied to transactions in this category" },
    ],
  },

  ProjInvoiceTable: {
    name: "ProjInvoiceTable",
    description: "Project billing contract header (shown as Project contracts in the D365FO UI). Defines payment terms, currency, posting profile, and invoice format for one or more projects. ProjTable.ProjInvoiceProjId is the FK into this table.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/main/projinvoicetable",
    fields: [
      { name: "ProjInvoiceProjId", type: "String", note: "Id of the project contract; projects and invoices point to it" },
      { name: "CurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Invoice currency" },
      { name: "CashDisc", type: "String", fkTarget: "CashDisc.CashDiscCode", note: "Cash discount terms for the billing contract." },
    ],
  },

  ProjOnAccTrans: {
    name: "ProjOnAccTrans",
    description: "On-account (billing milestone) transaction — a pre-billing record entered against a project contract to capture fixed-amount milestones before actual transactions accrue. Milestone lines are included in invoice proposals and result in on-account invoice lines. Tracks completion status and supports fixed-price progress billing.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/transaction/projonacctrans",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate PK" },
      { name: "ProjID", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable; the project the milestone belongs to" },
      { name: "ActivityNumber", type: "String", fkTarget: "smmActivities.ActivityNumber", note: "FK → smmActivities.ActivityNumber; WBS task the milestone aligns to" },
      { name: "Description", type: "String", note: "Milestone description shown on the invoice" },
      { name: "TotalSalesAmountCur", type: "Real", note: "Billable amount for this milestone in transaction currency" },
      { name: "TransDate", type: "Date", note: "Milestone billing date" },
      { name: "IsMilestoneComplete", type: "Enum", note: "Flag: 1=milestone marked complete and ready to invoice" },
      { name: "CurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the on-account amount" },
    ],
  },

  ProjRevenueTrans: {
    name: "ProjRevenueTrans",
    description: "One posted fee (revenue) transaction of a project, for example from a fee journal, a service order, a subscription or revenue recognition. TransactionOrigin says which.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/transaction/projrevenuetrans",
    fields: [
      { name: "TransId", type: "String", note: "Natural key — unique accrual transaction ID" },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "FK → ProjTable; the fixed-price project being recognised" },
      { name: "CategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "FK → ProjCategory; revenue category driving the posting accounts" },
      { name: "TransDate", type: "Date", note: "Date the revenue accrual was recognised" },
      { name: "TotalSalesAmountCur", type: "Real", note: "Revenue amount accrued in transaction currency" },
      { name: "VoucherJournal", type: "String", note: "GL voucher; matches SubledgerVoucherGeneralJournalEntry.Voucher for the WIP-revenue accounting entry" },
      { name: "IsCorrection", type: "Enum", note: "Flag: 1=this row is a reversal/correction of a prior accrual" },
      { name: "LinePropertyId", type: "String", fkTarget: "ProjLineProperty.LinePropertyId", note: "FK → ProjLineProperty; controls whether line is chargeable and accrues revenue" },
    ],
  },

  AssetTable: {
    name: "AssetTable",
    description: "Fixed asset master record — one row per physical or intangible asset. Contains the asset ID, name, group classification, acquisition date, location, and default financial dimensions. All value model (AssetBook) and transaction (AssetTrans) records link back to AssetTable via AssetId.",
    module: "Fixed Assets",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/fixedassets/main/assettable",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "AssetId",
        type: "String",
        note: "Primary key — unique identifier assigned to each fixed asset",
      },
      {
        name: "Name",
        type: "String",
        note: "Descriptive name of the asset",
      },
      {
        name: "AssetGroup",
        type: "String",
        fkTarget: "AssetGroup.GroupId",
        note: "FK to the asset group that governs posting profiles and depreciation defaults",
      },
      {
        name: "AcquisitionDate_W",
        type: "Date",
        note: "Date the asset was acquired (w/o tax)",
      },
      {
        name: "AcquisitionPrice_W",
        type: "Real",
        note: "Acquisition price of the asset (without tax)",
      },
      {
        name: "AcquisitionValueNO",
        type: "Real",
        note: "Full acquisition value including any additional acquisition costs",
      },
      {
        name: "Location",
        type: "String",
        note: "Physical location of the asset",
      },
      {
        name: "SerialNum",
        type: "String",
        note: "Manufacturer serial number or asset tag",
      },
      {
        name: "DefaultDimension",
        type: "Int64",
        fkTarget: "DimensionAttributeValueSet.RecId",
        note: "FK to the default financial dimension set for this asset",
      },
    ],
  },

  AssetBook: {
    name: "AssetBook",
    description: "Value model (depreciation book) assigned to a fixed asset. One asset can have multiple AssetBook rows (e.g. a tax book and a statutory book). Defines acquisition cost, scrap value, service life, depreciation profile, and holds running depreciation values.",
    module: "Fixed Assets",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/fixedassets/main/assetbook",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "AssetId",
        type: "String",
        fkTarget: "AssetTable.AssetId",
        note: "FK to the asset this book belongs to",
      },
      {
        name: "BookId",
        type: "String",
        note: "The book, such as statutory or tax. Together with AssetId it is the key",
      },
      {
        name: "AcquisitionDate",
        type: "Date",
        note: "Date the asset was acquired under this book",
      },
      {
        name: "AcquisitionPrice",
        type: "Real",
        note: "Acquisition cost recorded in this value model",
      },
      {
        name: "ScrapValue",
        type: "Real",
        note: "Residual value at end of useful life (minimum net book value)",
      },
      {
        name: "ServiceLife",
        type: "Real",
        note: "Total useful life in years for depreciation calculation",
      },
      {
        name: "DepreciationProfile",
        type: "String",
        fkTarget: "AssetDepreciationProfile.DepreciationProfileId",
        note: "FK to the depreciation profile defining the calculation method",
      },
      {
        name: "DepreciationConvention",
        type: "Enum",
        note: "How the first and last period count, for example half year, full month or mid quarter",
      },
      {
        name: "Status",
        type: "Enum",
        note: "Where the asset is in this book: not yet acquired, open, suspended, closed, sold or scrapped",
      },
    ],
  },

  AssetTrans: {
    name: "AssetTrans",
    description: "Individual fixed asset transaction rows — one per acquisition, depreciation run, impairment, revaluation, or disposal event. Linked to the AssetBook (value model) and posts GL entries via LedgerDimension.",
    module: "Fixed Assets",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/fixedassets/transaction/assettrans",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "AssetId",
        type: "String",
        fkTarget: "AssetTable.AssetId",
        note: "FK to the asset that this transaction belongs to",
      },
      {
        name: "BookId",
        type: "String",
        fkTarget: "AssetBook.BookId",
        note: "FK to the value model (book) that this transaction applies to",
      },
      {
        name: "TransType",
        type: "Enum",
        note: "Kind of transaction: acquisition, depreciation, revaluation, disposal by sale or scrap, and adjustments of these",
      },
      {
        name: "TransDate",
        type: "Date",
        note: "Date of the transaction",
      },
      {
        name: "AmountCur",
        type: "Real",
        note: "Transaction amount in the original currency",
      },
      {
        name: "AmountMST",
        type: "Real",
        note: "Transaction amount in the accounting currency",
      },
      {
        name: "CurrencyCode",
        type: "String",
        fkTarget: "Currency.CurrencyCode",
        note: "ISO currency code of the transaction",
      },
      {
        name: "LedgerDimension",
        type: "Int64",
        fkTarget: "DimensionAttributeValueCombination.RecId",
        note: "FK to the GL ledger account and dimensions this transaction posts to",
      },
      {
        name: "Voucher",
        type: "String",
        note: "Voucher number linking to the GeneralJournalEntry",
      },
    ],
  },

  AssetGroup: {
    name: "AssetGroup",
    description: "Groups fixed assets and gives defaults such as type, location and number sequence. Books and posting profiles are set up separately.",
    module: "Fixed Assets",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/finance/fixedassets/group/assetgroup",
    fields: [
      {
        name: "RecId",
        type: "Int64",
        note: "Surrogate primary key",
      },
      {
        name: "GroupId",
        type: "String",
        note: "Primary key — unique code identifying the asset group (e.g. 'EQ-VEHICLE')",
      },
      {
        name: "Name",
        type: "String",
        note: "Human-readable name of the asset group",
      },
      {
        name: "AssetType",
        type: "Enum",
        note: "Enum classifying asset type (Tangible, Intangible, Financial)",
      },
      {
        name: "CapitalizationThreshold",
        type: "Real",
        note: "Minimum cost above which an item must be capitalised as a fixed asset",
      },
      {
        name: "Location",
        type: "String",
        note: "Default location assigned to assets in this group",
      },
      {
        name: "MajorType",
        type: "String",
        note: "Major type classification for reporting purposes",
      },
    ],
  },

  AgreementHeader: {
    name: "AgreementHeader",
    description: "Purchase and sales agreement (blanket order) header — the shared agreement framework header storing the classification, currency, validity window, and state of every agreement, whether it is a purchase agreement or a sales agreement. AgreementLine holds the committed quantities and prices beneath it.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/worksheetheader/agreementheader",
    fields: [
      { name: "AgreementClassification", type: "Int64", fkTarget: "AgreementClassification.RecId", note: "Agreement classification (purchase agreement, sales agreement, etc.) that determines which lines and defaults apply." },
      { name: "Currency", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency for the agreement amounts; inherited by releases created against it." },
      { name: "DefaultDimension", type: "Int64", fkTarget: "DimensionAttributeValueSet.RecId", note: "Default financial dimension set applied to releases when the line has no explicit dimensions." },
      { name: "Language", type: "String", fkTarget: "LanguageTable.LanguageId", note: "Document language used for agreement printouts." },
      { name: "Originator", type: "Int64", fkTarget: "DirPerson.RecId", note: "Person who originated the agreement (inside contact)." },
      { name: "AgreementState", type: "Enum", note: "On hold, effective or closed. Orders can use the agreement only when it is effective" },
      { name: "EarliestLineEffectiveDate", type: "Date", note: "Earliest effective date across all child lines; drives the agreement validity window shown in the UI." },
      { name: "LatestLineExpirationDate", type: "Date", note: "Latest expiration date across all child lines." },
    ],
  },

  AgreementLine: {
    name: "AgreementLine",
    description: "Agreement line — the committed quantity and price for one item, category, or project on an agreement header. Sales and purchase orders released against the agreement consume the committed amount and cannot exceed it when the max-enforced flag is set.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/worksheetline/agreementline",
    fields: [
      { name: "Agreement", type: "Int64", fkTarget: "AgreementHeader.RecId", note: "Parent agreement header this line belongs to." },
      { name: "EffectiveDate", type: "Date", note: "Date the line becomes valid; releases before this date are rejected." },
      { name: "ExpirationDate", type: "Date", note: "Date the line stops being valid." },
      { name: "Category", type: "Int64", fkTarget: "EcoResCategory.RecId", note: "Procurement/sales category when the line is category-based rather than item-based." },
      { name: "Currency", type: "String", fkTarget: "Currency.CurrencyCode", note: "Line currency; normally inherited from the header." },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "Inventory dimension combination the commitment is restricted to (e.g. a specific site/warehouse)." },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Committed item; mutually exclusive with Category depending on AgreementLineProduct." },
      { name: "ProjectProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the agreement line is tied to, for project purchase/sales agreements." },
    ],
  },

  ForecastSales: {
    name: "ForecastSales",
    description: "Sales forecast (demand forecast) entry — one row per item/project forecast by model, period, and quantity. Master planning consumes these rows as independent demand so that planned orders cover forecast demand as well as actual sales orders. CDM display name: 'Sales forecast'.",
    module: "Master Planning",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/masterplanning/worksheetline/forecastsales",
    fields: [
      { name: "Currency", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the forecasted sales amount." },
      { name: "ModelId", type: "String", fkTarget: "ForecastModel.ModelId", note: "Forecast model the entry belongs to; master plans reference one or more models for demand reduction." },
      { name: "StartDate", type: "Date", note: "Start of the forecast bucket; combined with Freq/FreqCode to derive the requirement date." },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Forecasted item; null for pure project-fee forecasts." },
      { name: "CustAccountId", type: "String", fkTarget: "CustTable.AccountNum", note: "Customer the forecasted demand is attributed to, when known." },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the forecast is booked against, for project demand forecasting." },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "Inventory dimensions (site/warehouse) the forecasted demand is planned for." },
      { name: "SalesQty", type: "Real", note: "Forecasted sales quantity in SalesUnitId for the bucket." },
    ],
  },

  InventCostList: {
    name: "InventCostList",
    description: "Inventory cost calculation work list — transient rows the inventory closing and recalculation process writes while it walks the BOM levels for one voucher. Each row records the item, BOM level, and iteration the cost run is currently at; rows are consumed and cleared as the run progresses.",
    module: "Inventory Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/transactionline/inventcostlist",
    fields: [
      { name: "Voucher", type: "String", note: "Voucher of the inventory closing/recalculation run this work-list row belongs to." },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item whose cost is being calculated." },
      { name: "Bundle", type: "Int64", fkTarget: "InventCostBundleList.RecId", note: "Cost bundle the row was grouped into for parallel processing." },
      { name: "InventCostListItemStatus", type: "Enum", note: "Processing status of the row (not started / in progress / done)." },
      { name: "BOMLevel", type: "Int", note: "BOM explosion level being costed — low-level items are costed before their parents." },
      { name: "NumOfIteration", type: "Int", note: "Iteration counter for items that require repeated costing passes." },
      { name: "StartDateTime", type: "UtcDateTime", note: "Timestamp the row started processing." },
      { name: "EndDateTime", type: "UtcDateTime", note: "Timestamp the row finished processing." },
    ],
  },

  LedgerConsolidateHist: {
    name: "LedgerConsolidateHist",
    description: "General ledger consolidation history — one row per consolidation run performed for a legal entity, recording the template used, the date range consolidated, the originating company, and whether the result was reviewed or reversed. LedgerConsolidateHistRef links each run to the consolidation transactions it produced.",
    module: "General Ledger / Consolidations",
    docsUrl: "https://learn.microsoft.com/en-us/dynamics365/finance/general-ledger/financial-consolidations-currency-translation",
    fields: [
      { name: "ConsolidateTemplate", type: "Int64", fkTarget: "LedgerConsolidateTemplate.RecId", note: "Consolidation template that defined the accounts, ranges, and options used for this run." },
      { name: "CompanyIdOrigin", type: "String", fkTarget: "DataArea.id", note: "Source legal entity whose transactions were consolidated into the current company." },
      { name: "BatchJobId", type: "Int64", fkTarget: "BatchJob.RecId", note: "Batch job that executed the consolidation, when run in batch." },
      { name: "Description", type: "String", note: "Free-text description of the consolidation run." },
      { name: "FromDate", type: "Date", note: "Start of the transaction date range that was consolidated." },
      { name: "ToDate", type: "Date", note: "End of the transaction date range that was consolidated." },
      { name: "ProcessDateTime", type: "UtcDateTime", note: "When the consolidation was processed." },
      { name: "Reviewed", type: "Enum", note: "Whether a reviewer has signed off the run; once reviewed, Notes can no longer be edited." },
    ],
  },

  LedgerConsolidateTemplate: {
    name: "LedgerConsolidateTemplate",
    description: "Consolidation template — defines one reusable set of consolidation options: which account range and amount source to take from the source company, the target account range, the exchange-rate type for currency translation, and whether budget or actual balances are transferred.",
    module: "General Ledger / Consolidations",
    docsUrl: "https://learn.microsoft.com/en-us/dynamics365/finance/general-ledger/financial-consolidations-currency-translation",
    fields: [
      { name: "Name", type: "String", note: "Template identifier selected when a consolidation is run." },
      { name: "BudgetExchangeRateType", type: "Int64", fkTarget: "ExchangeRateType.RecId", note: "Exchange-rate type used to translate budget balances when TransferBudget is enabled." },
      { name: "ConsolidateAccountGroup", type: "Int64", fkTarget: "LedgerConsolidateAccountGroup.RecId", note: "Consolidation account group used to map source accounts to target accounts." },
      { name: "Description", type: "String", note: "Human-readable description of what the template does." },
      { name: "ConsolidateAccountSource", type: "Enum", note: "Selects whether accounts come from the consolidation account group or directly from the source accounts." },
      { name: "ProcessMode", type: "Enum", note: "Whether elimination only makes a proposal or posts at once" },
      { name: "FromAccount", type: "String", fkTarget: "MainAccount.MainAccountId", note: "Start of the main account range to consolidate from the source company." },
      { name: "ToAccount", type: "String", fkTarget: "MainAccount.MainAccountId", note: "End of the main account range to consolidate from the source company." },
    ],
  },

  MarkupAutoTable: {
    name: "MarkupAutoTable",
    description: "Automatic charges setup — one row per rule that tells the system to add a charge line (markup) automatically to a purchase or sales order header/line. Each rule is a polymorphic combination: an account code/relation (customer, vendor, or group), an item code/relation (item, item group, or all), a delivery-mode code/relation, and an optional channel, matched by module type. CDM display name: 'Auto charges'.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/group/markupautotable",
    fields: [
      { name: "AccountCode", type: "Enum", note: "Whether the rule is for one account, a charges group or all accounts" },
      { name: "AccountRelation", type: "String", fkTarget: "CustTable.AccountNum", note: "The account matched by AccountCode — a customer/vendor account or a group id, depending on the code." },
      { name: "ItemCode", type: "Enum", note: "Whether the rule is for one item, a charges group or all items" },
      { name: "ItemRelation", type: "String", fkTarget: "InventTable.ItemId", note: "The item matched by ItemCode — an item id, item group, or category id." },
      { name: "DlvModeCode", type: "Enum", note: "Granularity of the delivery-mode match: All / Table / Group." },
      { name: "DlvModeRelation", type: "String", fkTarget: "DlvMode.Code", note: "The delivery mode or delivery-mode group this rule applies to." },
      { name: "ModuleType", type: "Enum", note: "Where the charge applies: customer (sales), vendor (purchase), inventory or delivery" },
      { name: "ModuleCategory", type: "Enum", note: "Whether the charge lands on the order header or on each order line." },
    ],
  },

  ProjInvoiceJour: {
    name: "ProjInvoiceJour",
    description: "Posted project invoice journal — the posted customer invoice header for project billing, holding invoice totals, tax, currency and exchange rate, payment terms, and the print/electronic-invoice state. One row per posted project invoice; ProjInvoiceTrans and the per-type line tables (ProjInvoiceEmpl/Item/Cost/Revenue/OnAcc) link back to it by ProjInvoiceId.",
    module: "Project Management and Accounting",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/professionalservices/projectmanagementandaccounting/transaction/projinvoicejour",
    fields: [
      { name: "InvoiceDate", type: "Date", note: "Invoice document date used for posting and aging." },
      { name: "ProjInvoiceId", type: "String", note: "Number of the posted project invoice" },
      { name: "InvoiceAccount", type: "String", fkTarget: "CustTable.AccountNum", note: "Customer account that is invoiced; may differ from the order account in third-party billing." },
      { name: "OrderAccount", type: "String", fkTarget: "CustTable.AccountNum", note: "Customer account the work was ordered by." },
      { name: "CurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Invoice transaction currency." },
      { name: "ProjInvoiceProjId", type: "String", fkTarget: "ProjInvoiceTable.ProjInvoiceProjId", note: "Billing contract (project contract) the invoice was issued under." },
      { name: "ProposalId", type: "String", fkTarget: "ProjProposalJour.ProposalId", note: "Invoice proposal the posted invoice was created from." },
      { name: "InvoiceAmount", type: "Real", note: "Invoice total in the transaction currency, excluding the rounding-off adjustment." },
    ],
  },

  ReqPlanVersion: {
    name: "ReqPlanVersion",
    description: "Master plan version — identifies one versioned snapshot of a master plan's output. Master planning writes ReqTrans rows tagged with the version, letting planners compare scenarios and firm planned orders from a specific version. CDM display name: 'Master plan versions'.",
    module: "Master Planning",
    docsUrl: "https://learn.microsoft.com/en-us/dynamics365/supply-chain/master-planning/coverage-settings",
    fields: [
      { name: "Active", type: "Enum", note: "Whether this plan version is the active one used as the default view for net requirements." },
      { name: "ReqPlanDataAreaId", type: "String", fkTarget: "ReqPlan.dataAreaId", note: "Legal entity the plan version belongs to." },
      { name: "ReqPlanId", type: "String", note: "Master plan the version was generated by." },
      { name: "LastCostCalculationDateTime", type: "UtcDateTime", note: "When costing was last calculated for this version." },
      { name: "SysRowVersionNumber", type: "Int64", note: "Internal row-version token used for optimistic concurrency." },
    ],
  },

  ResResourceIdentifier: {
    name: "ResResourceIdentifier",
    description: "Resource identifier — maps a project/operations resource to the record it represents via a generic (RefTableId, RefRecId) pair. A resource can point at a worker (HcmWorker), a machine or work centre (WrkCtrTable), or another resource table; this indirection is what lets one resource pool mix people and equipment.",
    module: "Project Management and Accounting",
    fields: [
      { name: "RefRecId", type: "Int64", note: "Surrogate key of the underlying record the resource stands for; which table it points at is decided by RefTableId, so it must not be narrowed to one target." },
      { name: "RefTableId", type: "Int", note: "Table id of the underlying record; together with RefRecId forms the polymorphic resource pointer." },
    ],
  },

  SMADispatchWorkerSetup: {
    name: "SMADispatchWorkerSetup",
    description: "Dispatch worker setup — assigns a worker to a dispatch team inside a company. This is the worker↔team bridge the dispatch board reads when it lists the technicians available for a team's service activities; the team's owner sits on SMADispatchTeamTable.",
    module: "Service Management",
    fields: [
      { name: "RecId", type: "Int64", note: "PK – surrogate key" },
      { name: "DispatchTeamDataAreaId", type: "String", note: "Company of the dispatch team. A worker can be in one team only" },
      { name: "DispatchTeamId", type: "String", fkTarget: "SMADispatchTeamTable.DispatchTeamId", note: "FK → SMADispatchTeamTable.DispatchTeamId – team the worker belongs to." },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "FK → HcmWorker – worker assigned to the dispatch team." },
    ],
  },

  SMADispatchTeamTable: {
    name: "SMADispatchTeamTable",
    description: "Service dispatch team — a named team of service technicians used by the dispatch board to assign service activities. The team has an owner (the responsible worker) and members defined in the related dispatch team member table.",
    module: "Service Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/servicemanagement/group/smadispatchteamtable",
    fields: [
      { name: "DispatchTeamId", type: "String", note: "Primary key — team identifier shown on the dispatch board." },
      { name: "WorkerOwner", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker who owns the team and is responsible for its activities." },
      { name: "Description", type: "String", note: "Free-text description of the team's purpose or coverage area." },
    ],
  },

  WHSCycleCountPlan: {
    name: "WHSCycleCountPlan",
    description: "Warehouse cycle count plan — a recurring instruction to count the on-hand inventory that matches a location query and an item query, on the schedule defined by DaysBetween, creating cycle count work when it runs. The plan names the work pool and work template used to generate the counting work.",
    module: "Warehouse Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/main/whscyclecountplan",
    fields: [
      { name: "CycleCountPlanId", type: "String", note: "Primary key — cycle count plan identifier." },
      { name: "WorkPoolId", type: "String", fkTarget: "WHSWorkPool.WorkPoolId", note: "Work pool that counting work generated by this plan is assigned to." },
      { name: "WorkTemplateCode", type: "String", fkTarget: "WHSWorkTemplateTable.WorkTemplateCode", note: "Work template controlling the counting work's steps and directives." },
      { name: "Description", type: "String", note: "Free-text description of the plan." },
      { name: "DaysBetween", type: "Int", note: "Number of days between successive count runs." },
      { name: "MaxCounts", type: "Int", note: "Maximum number of counting lines the plan may generate per run — caps the workload." },
      { name: "ItemQuery", type: "Container", note: "Packed query selecting which items the plan counts." },
      { name: "LocationQuery", type: "Container", note: "Packed query selecting which locations the plan counts." },
    ],
  },

  WHSWorkLineCycleCount: {
    name: "WHSWorkLineCycleCount",
    description: "Cycle count work line — the counting instruction for one item/location/license-plate combination on a warehouse cycle count work order. Holds the expected quantity, the quantity the worker counted, and the reconciliation flag indicating whether the count matched or triggered an adjustment.",
    module: "Warehouse Management",
    docsUrl: "https://learn.microsoft.com/en-us/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/worksheetline/whsworklinecyclecount",
    fields: [
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "Inventory dimensions (location, license plate, status) being counted." },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item being counted at this location." },
      { name: "LineNum", type: "Real", fkTarget: "WHSWorkLine.LineNum", note: "Line number within the parent counting work order." },
      { name: "WorkId", type: "String", fkTarget: "WHSWorkTable.WorkId", note: "Parent cycle count work order." },
      { name: "QtyCounted", type: "Real", note: "Quantity the worker physically counted." },
      { name: "QtyExpected", type: "Real", note: "On-hand quantity the system expected at the location." },
      { name: "CountingReasonCode", type: "String", fkTarget: "InventCountingReasonCode.ReasonCode", note: "Reason code explaining why an adjustment was accepted." },
      { name: "CycleCountCounted", type: "Enum", note: "Whether the line has already been counted." },
    ],
  },

  SysTableIdTable: {
    name: "SysTableIdTable",
    description: "System table id lookup — maps every table's numeric table id to its table name. Reflects the application's table-id allocation and is used by the generic reference framework (RefTableId) to resolve which table a RecId belongs to.",
    module: "System Administration – Security",
    fields: [
      { name: "Id", type: "Int", note: "Numeric table id assigned at compile time; the value stored in RefTableId columns." },
      { name: "Name", type: "String", note: "Table name that the numeric id resolves to." },
    ],
  },

  AgreementHeaderDefaultHistory: {
    name: "AgreementHeaderDefaultHistory",
    description: "Older versions of the default values on an agreement header.",
    module: "Procurement and Sourcing",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/procurementandsourcing/transactionheader/agreementheaderdefaulthistory",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key; not exposed by the CDM field list but present on every table" },
      { name: "AgreementHeaderHistory", type: "Int64", fkTarget: "AgreementHeaderHistory.RecId", note: "Reference to the agreement header history record these defaults belong to" },
      { name: "CashDiscountCode", type: "String", fkTarget: "CashDisc.CashDiscCode", note: "Cash discount code applied to the agreement" },
      { name: "CashDiscountDataAreaId", type: "String", fkTarget: "CashDisc.dataAreaId", note: "Company that owns the cash discount code" },
      { name: "ContactPerson", type: "String", fkTarget: "ContactPerson.ContactPersonId", note: "Contact person for the agreement" },
      { name: "ContactPersonDataAreaId", type: "String", fkTarget: "ContactPerson.dataAreaId", note: "Company that owns the contact person record" },
      { name: "DeliveryMode", type: "String", fkTarget: "DlvMode.Code", note: "Delivery mode used for the agreement" },
      { name: "DeliveryModeDataAreaId", type: "String", fkTarget: "DlvMode.dataAreaId", note: "Company that owns the delivery mode" },
      { name: "DeliveryName", type: "String", note: "Delivery name recorded on the agreement history record" },
      { name: "DeliveryPostalAddress", type: "Int64", fkTarget: "LogisticsPostalAddress.RecId", note: "Reference to the delivery postal address record" },
      { name: "DeliveryTerm", type: "String", fkTarget: "DlvTerm.Code", note: "Delivery terms assigned to the agreement" },
      { name: "DeliveryTermDataAreaId", type: "String", fkTarget: "DlvTerm.dataAreaId", note: "Company that owns the delivery terms code" },
      { name: "ExternalReference", type: "String", note: "External reference text entered for the agreement" },
      { name: "MiscChargeGroup", type: "String", fkTarget: "MarkupGroup.GroupId", note: "Miscellaneous charge group assigned to the agreement" },
      { name: "MiscChargeGroupApplicationModule", type: "Enum", fkTarget: "MarkupGroup.Module", note: "Module where the miscellaneous charge group applies: inventory, customer, vendor, or delivery" },
      { name: "MiscChargeGroupDataAreaId", type: "String", fkTarget: "MarkupGroup.dataAreaId", note: "Company that owns the miscellaneous charge group" },
      { name: "PaymentSchedule", type: "String", fkTarget: "PaymSched.Name", note: "Payment schedule assigned to the agreement" },
      { name: "PaymentScheduleDataAreaId", type: "String", fkTarget: "PaymSched.dataAreaId", note: "Company that owns the payment schedule" },
      { name: "PaymentTerms", type: "String", fkTarget: "PaymTerm.PaymTermId", note: "Payment terms assigned to the agreement" },
      { name: "PaymentTermsDataAreaId", type: "String", fkTarget: "PaymTerm.dataAreaId", note: "Company that owns the payment terms" },
      { name: "Project", type: "String", fkTarget: "ProjTable.ProjId", note: "Project associated with the agreement" },
      { name: "ProjectDataAreaId", type: "String", fkTarget: "ProjTable.dataAreaId", note: "Company that owns the project" },
    ],
  },

  BOM: {
    name: "BOM",
    description: "One component line of a bill of materials: which item, how much, and how it is consumed. The header is BOMTable.",
    module: "Product Information Management",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productinformationmanagement/main/bom",
    fields: [
      { name: "RecId", type: "Int64", note: "Surrogate primary key; not exposed by the CDM field list but present on every table" },
      { name: "BOMConsump", type: "Enum", note: "Whether component consumption is variable or constant" },
      { name: "BOMId", type: "String", fkTarget: "BOMTable.BOMId", note: "Identifier of the bill of materials" },
      { name: "BOMQty", type: "Real", note: "Quantity of the component for the number of products in BOMQtySerie" },
      { name: "BOMQtySerie", type: "Real", note: "Number of finished products that BOMQty is meant for" },
      { name: "BOMType", type: "Enum", note: "Type of BOM line: item, phantom, pegged supply, or vendor" },
      { name: "BomWHSReleasePolicy", type: "Enum", note: "Warehouse reservation policy for releasing the BOM line: allow partial or require full reservation" },
      { name: "Calculation", type: "Enum", note: "Whether the BOM line is included in cost calculation" },
      { name: "ConfigGroupId", type: "String", fkTarget: "ConfigGroup.ConfigGroupId", note: "Configuration group assigned to the BOM line" },
      { name: "Constant", type: "Real", note: "Constant value used in the BOM line formula" },
      { name: "Density", type: "Real", note: "Density value used in the BOM line formula" },
      { name: "Depth", type: "Real", note: "Depth measurement used in the BOM line formula" },
      { name: "EndSchedConsump", type: "Enum", note: "Whether material consumption occurs at the end rather than start of the linked route operation" },
      { name: "Formula", type: "Enum", note: "Formula number from 0 to 5 used to calculate component consumption" },
      { name: "FromDate", type: "Date", note: "From date; EDT StartDate" },
      { name: "Height", type: "Real", note: "Height measurement used in the BOM line formula" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "Inventory dimensions that identify the component stock for the line" },
      { name: "ItemBOMId", type: "String", fkTarget: "BOMTable.BOMId", note: "Identifier of the sub-BOM used for this line" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item number of the component on the BOM line" },
      { name: "ItemRouteId", type: "String", fkTarget: "RouteTable.RouteId", note: "Route used to produce this component when it has its own sub-BOM" },
      { name: "LineCreationSequenceNumber", type: "Int", note: "Sequence number assigned when the BOM line is created" },
      { name: "LineNum", type: "Real", note: "Line number of the BOM line" },
      { name: "MaterialOverpickPercentage", type: "Real", note: "Percentage by which material picking may exceed the required quantity" },
      { name: "OprNum", type: "Int", note: "Operation number in the route where the component is consumed" },
      { name: "PDSBaseValue", type: "String", note: "Potency base value for the active ingredient on the BOM line" },
      { name: "PDSIngredientType", type: "Enum", note: "Ingredient role in potency management: none, active, compensating, or filler" },
      { name: "PDSInheritCoProductBatchAttrib", type: "Enum", note: "Inherit batch attributes to co-products; enum NoYes; EDT PDSInheritBatchAttrib" },
      { name: "PDSInheritCoProductShelfLife", type: "Enum", note: "Inherit shelf life dates to co-products; enum NoYes; EDT PDSInheritShelfLife" },
      { name: "PDSInheritEndItemBatchAttrib", type: "Enum", note: "Inherit batch attributes to end item; enum NoYes; EDT PDSInheritBatchAttrib" },
      { name: "PDSInheritEndItemShelfLife", type: "Enum", note: "Inherit shelf life dates to end item; enum NoYes; EDT PDSInheritShelfLife" },
      { name: "PdsCWQty", type: "Real", note: "Catch weight quantity of the component" },
      { name: "PmfFormulaPct", type: "Real", note: "Percentage share of the component in the formula" },
      { name: "PmfPctEnable", type: "Enum", note: "Percent controlled; enum NoYes; EDT NoYesId" },
      { name: "PmfPlanGroupId", type: "String", fkTarget: "PmfPlanGroup.PmfPlanGroupId", note: "Planning group assigned to the formula line" },
      { name: "PmfPlanGroupPriority", type: "Int", note: "Priority of the planning group assigned to the formula line" },
      { name: "PmfScalable", type: "Enum", note: "Scalable; enum NoYes; EDT NoYesId" },
      { name: "Position", type: "String", note: "Free text for where the component goes in the finished product" },
      { name: "ProdFlushingPrincip", type: "Enum", note: "When the component is consumed: start, finish, manual, picking, or not specified" },
      { name: "ProjSetSubProdToConsumed", type: "Enum", note: "Whether subproduction for the BOM line is automatically set to consumed" },
      { name: "RoundUp", type: "Enum", note: "Rounding method for component quantity: none, quantity, measurement configuration, or consumption" },
      { name: "RoundUpQty", type: "Real", note: "The component requirement is rounded up to a multiple of this quantity" },
      { name: "ScrapConst", type: "Real", note: "Fixed scrap quantity expected for the component" },
      { name: "ScrapVar", type: "Real", note: "Variable scrap percentage expected for the component" },
      { name: "ToDate", type: "Date", note: "To date; EDT EndDate" },
      { name: "UnitId", type: "String", fkTarget: "UnitOfMeasure.Symbol", note: "Unit of measure for the component quantity" },
      { name: "VendId", type: "String", fkTarget: "VendTable.AccountNum", note: "Vendor account associated with the BOM line" },
      { name: "Width", type: "Real", note: "Width measurement used in the BOM line formula" },
      { name: "WrkCtrConsumption", type: "Enum", note: "Whether the picking warehouse comes from the resource on the route operation instead of from the BOM line" },
    ],
  },

  RouteVersion: {
    name: "RouteVersion",
    description: "Production route version that assigns a route to an item for a validity and quantity range, with approval and activation status.",
    module: "Production",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/main/routeversion",
    fields: [
      { name: "RecId", type: "Int64", note: "Unique system record identifier for this route version" },
      { name: "Active", type: "Enum", note: "Whether this route version is active" },
      { name: "Approved", type: "Enum", note: "Whether this route version has been approved" },
      { name: "Approver", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker who approved the route version" },
      { name: "Construction", type: "Enum", note: "Whether this route version is still under construction" },
      { name: "FromDate", type: "Date", note: "First date on which this route version is valid" },
      { name: "FromQty", type: "Real", note: "Minimum quantity from which this route version is valid" },
      { name: "InventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "Inventory dimensions for which this route version is valid" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item produced with this route version" },
      { name: "Name", type: "String", note: "Name of the route version" },
      { name: "RouteId", type: "String", fkTarget: "RouteTable.RouteId", note: "Route assigned to this route version" },
      { name: "ToDate", type: "Date", note: "Last date on which this route version is valid" },
    ],
  },
  ProdJournalRoute: {
    name: "ProdJournalRoute",
    description: "Route-card production journal line recording reported operation time, quantities, completion, worker, and work center for a production order.",
    module: "Production",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/productioncontrol/worksheetline/prodjournalroute",
    fields: [
      { name: "RecId", type: "Int64", note: "Unique system record identifier for this route journal line" },
      { name: "Cancelled", type: "Enum", note: "Whether this route journal line is cancelled" },
      { name: "CategoryHoursId", type: "String", fkTarget: "RouteCostCategory.CostCategoryId", note: "Cost category used for hour costs on this line" },
      { name: "CategoryQtyId", type: "String", fkTarget: "RouteCostCategory.CostCategoryId", note: "Cost category used for quantity costs on this line" },
      { name: "DefaultDimension", type: "Int64", note: "Financial dimensions assigned to this journal line" },
      { name: "ErrorCause", type: "Enum", note: "Cause of the reported error: material, machine, operating staff, or none" },
      { name: "ExecutedPct", type: "Real", note: "Percentage of the operation completed in this journal line" },
      { name: "FinTag", type: "Int64", note: "Financial tag assigned to the journal line" },
      { name: "FromTime", type: "Time", note: "Time of day the work started" },
      { name: "HourPrice", type: "Real", note: "Hourly cost rate applied to reported hours" },
      { name: "Hours", type: "Real", note: "Number of hours reported on this journal line" },
      { name: "JobFinished", type: "Enum", note: "Whether the route job is finished" },
      { name: "JobId", type: "String", fkTarget: "ProdRouteJob.JobId", note: "Route job for which time is reported" },
      { name: "JobType", type: "Enum", note: "Route job type: queue before, setup, process, overlap, transport, queue after, or burden" },
      { name: "JournalId", type: "String", fkTarget: "ProdJournalTable.JournalId", note: "Identifier of the route card journal" },
      { name: "LineNum", type: "Real", note: "Line number within the route journal" },
      { name: "OprFinished", type: "Enum", note: "Whether the operation is finished" },
      { name: "OprId", type: "String", fkTarget: "RouteOprTable.OprId", note: "Operation identifier in the route" },
      { name: "OprNum", type: "Int", note: "Operation number on the production route" },
      { name: "OprPriority", type: "Enum", note: "Priority of the operation: primary or one of the secondary priorities" },
      { name: "PdsCWQtyError", type: "Real", note: "Catch weight quantity reported as error" },
      { name: "PdsCWQtyGood", type: "Real", note: "Catch weight quantity reported as good" },
      { name: "ProdId", type: "String", fkTarget: "ProdTable.ProdId", note: "Production order for which time is reported" },
      { name: "ProdInventDimId", type: "String", fkTarget: "InventDim.inventDimId", note: "Inventory dimensions of the produced item" },
      { name: "ProdPickList", type: "Enum", note: "Whether posting also consumes the BOM components of this operation" },
      { name: "ProdPickListJournalId", type: "String", fkTarget: "ProdJournalTable.JournalId", note: "Pick list journal linked to this route journal line" },
      { name: "ProdReportFinished", type: "Enum", note: "Whether the production order is reported as finished with this operation" },
      { name: "ProdReportFinishedJournalId", type: "String", fkTarget: "ProdJournalTable.JournalId", note: "Report-as-finished journal linked to this route journal line" },
      { name: "QtyError", type: "Real", note: "Quantity reported as error for the operation" },
      { name: "QtyGood", type: "Real", note: "Quantity reported as good for the operation" },
      { name: "QtyPrice", type: "Real", note: "Price per quantity unit reported on this line" },
      { name: "ReleaseKindId_RU", type: "String", note: "Release or rejection kind for Russian production reporting" },
      { name: "StornoPhysical_RU", type: "Enum", note: "Whether this Russian production transaction is a physical storno reversal" },
      { name: "ToTime", type: "Time", note: "Time of day the work ended" },
      { name: "TransDate", type: "Date", note: "Date of the route journal transaction" },
      { name: "Voucher", type: "String", note: "Voucher number assigned to the journal transaction" },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker who reported the operation time" },
      { name: "WrkCtrId", type: "String", fkTarget: "WrkCtrTable.WrkCtrId", note: "Resource that did the operation" },
    ],
  },
  InventClosing: {
    name: "InventClosing",
    description: "Inventory close run record containing its execution date, voucher, status, parameters, and cancellation or recalculation state.",
    module: "Inventory",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/inventory/transactionheader/inventclosing",
    fields: [
      { name: "RecId", type: "Int64", note: "Unique system record identifier for this inventory closing run" },
      { name: "Active", type: "Enum", note: "Whether this inventory closing run is active" },
      { name: "AdjustmentSpec", type: "Enum", note: "Level at which inventory adjustments are specified: total, item group, or item number" },
      { name: "AdjustmentType", type: "Enum", note: "Type of inventory adjustment: transaction, on-hand, closing, recalculation, revaluation, or pre-close" },
      { name: "BOMLevel", type: "Int", note: "Bill of materials level processed by the inventory closing run" },
      { name: "CancelClosingRefRecId", type: "Int64", fkTarget: "InventClosing.RecId", note: "Reference to the inventory closing run being cancelled" },
      { name: "CancelRecalculation", type: "Enum", note: "Whether recalculations dated after this closing are canceled first" },
      { name: "Cancellation", type: "Enum", note: "Whether this inventory closing run is a cancellation run" },
      { name: "End", type: "Time", note: "Time of day the run ended" },
      { name: "Executed", type: "Date", note: "Date the inventory closing run was executed" },
      { name: "HelpersCreated", type: "Enum", note: "Whether the helper data needed to resume inventory closing has been created" },
      { name: "InventCostStatus", type: "Enum", note: "Current status of inventory costing: ended, ledger posting, or calculation" },
      { name: "InventSumDateFinancialCalcFinished_RU", type: "Enum", note: "Whether the Russian on-hand date financial calculation has finished" },
      { name: "InventTransCurrency_RU", type: "Enum", note: "Currency used for Russian inventory transactions: primary or secondary currency" },
      { name: "Ledger", type: "Enum", note: "Whether the inventory closing run posts its adjustments to the general ledger" },
      { name: "LedgerCorrection", type: "Enum", note: "Whether the closing run posts general ledger corrections" },
      { name: "LedgerPostingBatch", type: "Int64", note: "Batch job that posts this run to the general ledger" },
      { name: "MaxIterations", type: "Int", note: "Highest number of rounds the closing makes to pass cost adjustments through" },
      { name: "MinTransferValue", type: "Real", note: "Smallest cost adjustment that is still passed on to linked transactions" },
      { name: "NextRunNum", type: "Int", note: "Number to be assigned to the next inventory closing run" },
      { name: "Notes", type: "String", note: "Free-text notes about the inventory closing run" },
      { name: "NumOfIteration", type: "Int", note: "Number of iterations performed by the inventory closing run" },
      { name: "PeriodCode", type: "String", note: "Date interval code used to find the closing date" },
      { name: "ProdJournal", type: "Enum", note: "Whether production journals are included during inventory closing" },
      { name: "RunNum", type: "Int", note: "Run number of the inventory closing run" },
      { name: "RunRecalculation", type: "Enum", note: "Whether a recalculation follows after the closing" },
      { name: "ShouldSummarizeInfolog", type: "Enum", note: "Whether the run's Infolog messages should be summarized" },
      { name: "Start", type: "Time", note: "Time of day the run started" },
      { name: "StopOnError", type: "Enum", note: "Whether the closing run stops when an error occurs" },
      { name: "StopRunning", type: "Enum", note: "Whether the currently running closing job should stop" },
      { name: "StornoAdjustment_RU", type: "Enum", note: "Russian storno adjustment option for inventory closing: unknown, no, or yes" },
      { name: "TransDate", type: "Date", note: "Transaction date of the inventory closing run" },
      { name: "Voucher", type: "String", note: "Voucher number of the inventory closing transaction" },
    ],
  },
  ForecastModel: {
    name: "ForecastModel",
    description: "Forecast model header that identifies a demand forecast model and its related project budget behavior and submodel.",
    module: "Master Planning",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/masterplanning/group/forecastmodel",
    fields: [
      { name: "RecId", type: "Int64", note: "Unique system record identifier for this forecast model" },
      { name: "Blocked", type: "Enum", note: "Whether the forecast model is blocked from use" },
      { name: "Cov", type: "Enum", note: "Whether the forecast model is used to generate cash flow forecasts" },
      { name: "ModelId", type: "String", note: "Identifier of the forecast model" },
      { name: "ProjBudgetType", type: "Enum", note: "Project budget type used for forecast control: none, original, remaining, or carry-forward" },
      { name: "ProjCheckExpenseBudget", type: "Enum", note: "Whether project expense budgets are checked against the forecast" },
      { name: "ProjCheckHourBudget", type: "Enum", note: "Whether project hour budgets are checked against the forecast" },
      { name: "ProjCheckItemBudget", type: "Enum", note: "Whether project item budgets are checked against the forecast" },
      { name: "ProjExpenseReduction", type: "Enum", note: "Whether project expense transactions reduce the forecast" },
      { name: "ProjForecastWIPFixedPrice", type: "Enum", note: "Whether work in progress is forecast for fixed-price projects" },
      { name: "ProjForecastWIPInvestment", type: "Enum", note: "Whether work in progress is forecast for investment projects" },
      { name: "ProjForecastWIPTimeMaterial", type: "Enum", note: "Whether work in progress is forecast for time-and-material projects" },
      { name: "ProjHourReduction", type: "Enum", note: "Whether project hour transactions reduce the forecast" },
      { name: "ProjItemReduction", type: "Enum", note: "Whether project item transactions reduce the forecast" },
      { name: "SubModelId", type: "String", fkTarget: "ForecastModel.ModelId", note: "Identifier of the submodel under this forecast model" },
      { name: "Txt", type: "String", note: "Name or description of the forecast model" },
      { name: "Type", type: "Enum", note: "Whether this forecast record is a heading model or a submodel" },
      { name: "UseProjectDate", type: "Enum", note: "Whether the project date is used as the invoice date for project forecasts" },
    ],
  },
  ReqPlan: {
    name: "ReqPlan",
    description: "Master plan header defining the plan identity, type, forecast model, and whether forecast demand or supply is included.",
    module: "Master Planning",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/masterplanning/group/reqplan",
    fields: [
      { name: "RecId", type: "Int64", note: "Unique system record identifier for this master plan" },
      { name: "ForecastModelId", type: "String", fkTarget: "ForecastModel.ModelId", note: "Forecast model supplying demand or supply to the master plan" },
      { name: "ForecastReduceType", type: "Enum", note: "How actual orders reduce the forecast: none, percentage, reduction key, or open-order period" },
      { name: "MCRReqPlanIdContinuity", type: "String", note: "Continuity plan identifier linked to this master plan" },
      { name: "Name", type: "String", note: "Name of the master plan" },
      { name: "PlanType", type: "Enum", note: "Master plan type: scheduling plan, forecast plan, or continuity plan" },
      { name: "ReqPlanId", type: "String", note: "Identifier of the master plan" },
      { name: "UseForecastDemand", type: "Enum", note: "Whether forecast demand is included in the master plan" },
      { name: "UseForecastSupply", type: "Enum", note: "Whether forecast supply is included in the master plan" },
    ],
  },
  ReqTransFirmLog: {
    name: "ReqTransFirmLog",
    description: "Master planning firming log entry recording the source reference, firmed document reference, item, quantity, date, and user.",
    module: "Master Planning",
    docsUrl: "https://learn.microsoft.com/common-data-model/schema/core/operationscommon/tables/supplychain/masterplanning/transaction/reqtransfirmlog",
    fields: [
      { name: "RecId", type: "Int64", note: "Unique system record identifier for this firming log entry" },
      { name: "InventTransId", type: "String", note: "Lot id of the order line that firming created" },
      { name: "InventTransRefId", type: "String", note: "Number of the order or journal that firming created" },
      { name: "InventTransType", type: "Enum", note: "Kind of document that firming created, such as a purchase or production order" },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item number on the firmed transaction" },
      { name: "Qty", type: "Real", note: "Quantity that was firmed" },
      { name: "RefId", type: "String", note: "Planned order reference of the firmed transaction" },
      { name: "RefType", type: "Enum", note: "Kind of requirement that was firmed, such as a planned purchase or production order" },
      { name: "ReqFirmDate", type: "Date", note: "Date when the transaction was firmed" },
      { name: "ReqFirmUserId", type: "String", note: "User who firmed the transaction" },
      { name: "ReqPlanId", type: "String", fkTarget: "ReqPlan.ReqPlanId", note: "Master plan in which the transaction was firmed" },
    ],
  },

  VendPurchOrderJour: {
    name: "VendPurchOrderJour",
    description: "One row is a posted confirmation of a purchase order for a vendor, written when the purchase order confirmation journal is posted.",
    module: "Procurement and Sourcing",
    fields: [
      { name: "PurchId", type: "String", fkTarget: "PurchTable.PurchId", note: "Purchase order this confirmation journal row belongs to." },
      { name: "PurchOrderDocNum", type: "String", note: "Confirmation document number built from the purchase order ID and its version." },
      { name: "OrderAccount", type: "String", fkTarget: "VendTable.AccountNum", note: "Vendor account the confirmed purchase order is placed with." },
      { name: "PurchOrderDate", type: "Date", note: "Date of the confirmed purchase order." },
      { name: "Qty", type: "Real", note: "Total ordered quantity on the confirmed purchase order." },
      { name: "Amount", type: "Real", note: "Document currency amount of the confirmed purchase order." },
      { name: "SumTax", type: "Real", note: "Total tax amount on the confirmed purchase order." },
      { name: "SumLineDisc", type: "Real", note: "Total line discount amount on the confirmed purchase order." },
      { name: "ExchRate", type: "Real", note: "Exchange rate used for the confirmed purchase order." },
      { name: "PurchTableVersion", type: "Int64", fkTarget: "PurchTableVersion.RecId", note: "Version snapshot of the purchase order this confirmation was created from." },
    ],
  },

  VendPackingSlipVersion: {
    name: "VendPackingSlipVersion",
    description: "One row is a version of a vendor packing slip recorded when a product receipt is posted.",
    module: "Procurement and Sourcing",
    fields: [
      { name: "VendPackingSlipJour", type: "Int64", fkTarget: "VendPackingSlipJour.RecId", note: "Vendor packing slip journal record this version belongs to." },
      { name: "InternalPackingSlipId", type: "String", note: "Internal packing slip identifier for the receipt." },
      { name: "Qty", type: "Real", note: "Delivered quantity recorded on this packing slip version." },
      { name: "VersionDateTime", type: "UtcDateTime", note: "Date and time the packing slip version was recorded." },
      { name: "LedgerVoucher", type: "String", note: "Ledger voucher generated by posting this packing slip version." },
      { name: "CostLedgerVoucher", type: "String", note: "Inventory cost ledger voucher for the receipt." },
      { name: "InterCompanyLedgerVoucher", type: "String", note: "Intercompany ledger voucher for the receipt, if any." },
      { name: "AccountingDate", type: "Date", note: "Accounting date used for the packing slip version." },
      { name: "Volume", type: "Real", note: "Total volume of goods on the packing slip version." },
      { name: "Weight", type: "Real", note: "Total weight of goods on the packing slip version." },
    ],
  },

  PurchTableVersion: {
    name: "PurchTableVersion",
    description: "One row is a saved version of a purchase order header, created when version tracking records changes to the order.",
    module: "Procurement and Sourcing",
    fields: [
      { name: "PurchId", type: "String", note: "Purchase order the version belongs to." },
      { name: "PurchIdDataAreaId", type: "String", note: "Legal entity of the purchase order." },
      { name: "VersionDateTime", type: "UtcDateTime", note: "Date and time the version was saved." },
      { name: "Proforma", type: "Enum", note: "Whether the version is a proforma purchase order." },
      { name: "IsArchived", type: "Enum", note: "Whether the version has been archived." },
    ],
  },

  SubledgerJournalEntry: {
    name: "SubledgerJournalEntry",
    description: "One row is a subledger journal entry for an accounting event, tracking its transfer to the general ledger.",
    module: "General Ledger",
    fields: [
      { name: "AccountingEvent", type: "Int64", fkTarget: "AccountingEvent.RecId", note: "Accounting event the subledger entry was created for." },
      { name: "Ledger", type: "Int64", fkTarget: "Ledger.RecId", note: "Ledger of the subledger journal entry." },
      { name: "Type", type: "Enum", note: "Accounting entry type, such as planned, committed or liability." },
      { name: "Status", type: "Enum", note: "Transfer status to the general ledger." },
      { name: "Voucher", type: "String", note: "Voucher assigned to the subledger journal entry." },
      { name: "PostingLayer", type: "Enum", note: "Posting layer of the entry, such as current or operations." },
      { name: "TransferId", type: "Int64", note: "Identifier grouping entries moved together in a transfer to the general ledger." },
      { name: "FiscalCalendarPeriod", type: "Int64", fkTarget: "FiscalCalendarPeriod.RecId", note: "Fiscal period the entry belongs to." },
      { name: "DocumentDate", type: "Date", note: "Document date of the source transaction." },
      { name: "DocumentNumber", type: "String", note: "Document number of the source transaction." },
    ],
  },

  LedgerEntryJournal: {
    name: "LedgerEntryJournal",
    description: "One row links a general journal entry to the ledger journal number and legal entity it originated from.",
    module: "General Ledger",
    fields: [
      { name: "JournalNumber", type: "String", note: "Number of the ledger journal the entry was posted from." },
      { name: "LedgerJournalTableDataAreaId", type: "String", note: "Legal entity of the originating ledger journal." },
    ],
  },

  BankReconciliationHeader: {
    name: "BankReconciliationHeader",
    description: "One row is a bank reconciliation worksheet for a bank account and cut-off date, written while statement lines are reconciled.",
    module: "Cash and Bank Management",
    fields: [
      { name: "ReconciliationId", type: "String", note: "Identifier of the bank reconciliation worksheet." },
      { name: "AccountId", type: "String", fkTarget: "BankAccountTable.AccountID", note: "Company bank account being reconciled." },
      { name: "CutOffDate", type: "Date", note: "Cut-off date of the reconciliation." },
      { name: "Description", type: "String", note: "Free-text description of the reconciliation." },
      { name: "IsReconciled", type: "Enum", note: "Whether the reconciliation has been completed." },
      { name: "ReconciledDate", type: "Date", note: "Date the reconciliation was completed." },
      { name: "InUseBy", type: "String", fkTarget: "UserInfo.id", note: "User who currently has the reconciliation open for editing." },
      { name: "BankReconciliationApprovalWFStatus", type: "Enum", note: "Workflow approval status of the reconciliation." },
      { name: "ReconcileBatchStatus", type: "Enum", note: "Batch processing status of the reconciliation." },
      { name: "SystemBlocked", type: "Enum", note: "Whether the reconciliation is blocked from processing." },
    ],
  },

  BankReconciliationMatching: {
    name: "BankReconciliationMatching",
    description: "One row is a matching result that links a bank statement line to a document or transaction during reconciliation.",
    module: "Cash and Bank Management",
    fields: [
      { name: "BankReconciliationHeader", type: "Int64", fkTarget: "BankReconciliationHeader.RecId", note: "Reconciliation worksheet this matching belongs to." },
      { name: "BankReconciliationMatchingType", type: "Enum", note: "Type of match, such as statement to document or document clearing." },
      { name: "BankReconciliationMatchRuleId", type: "String", note: "Matching rule that produced the match." },
      { name: "IsPending", type: "Enum", note: "Whether the matching is still pending confirmation." },
      { name: "Cancelled", type: "Enum", note: "Whether the match has been cancelled." },
      { name: "CancelledBy", type: "String", fkTarget: "UserInfo.id", note: "User who cancelled the match." },
      { name: "CancelledDate", type: "Date", note: "Date the match was cancelled." },
    ],
  },

  BankStmtISOAccountStatement: {
    name: "BankStmtISOAccountStatement",
    description: "One row is a bank statement header imported from an ISO 20022 statement file.",
    module: "Cash and Bank Management",
    fields: [
      { name: "Identification", type: "String", note: "Bank statement identifier from the imported statement." },
      { name: "BankAccountTable", type: "String", fkTarget: "BankAccountTable.AccountID", note: "Company bank account the statement belongs to." },
      { name: "AccountCurrency", type: "String", fkTarget: "Currency.CurrencyCodeISO", note: "Currency of the bank account on the statement." },
      { name: "BankStatementType", type: "Enum", note: "Type of statement, such as reconciliation statement." },
      { name: "Status", type: "Enum", note: "Processing status of the statement." },
      { name: "FromDateTime", type: "UtcDateTime", note: "Start date and time of the statement period." },
      { name: "ToDateTime", type: "UtcDateTime", note: "End date and time of the statement period." },
      { name: "Posted", type: "Enum", note: "Whether the statement has been posted." },
      { name: "Voucher", type: "String", note: "Voucher generated when the statement was posted." },
      { name: "BankStmtISODocument", type: "Int64", fkTarget: "BankStmtISODocument.RecId", note: "Imported ISO statement document record." },
    ],
  },

  BankStmtISOReportEntry: {
    name: "BankStmtISOReportEntry",
    description: "One row is a single entry (statement line) from an imported bank statement.",
    module: "Cash and Bank Management",
    fields: [
      { name: "BankStmtISOAccountStatement", type: "Int64", fkTarget: "BankStmtISOAccountStatement.RecId", note: "Bank statement header this entry belongs to." },
      { name: "Amount", type: "Real", note: "Amount of the statement entry." },
      { name: "AmountCreditDebitIndicator", type: "Enum", note: "Whether the entry is a debit or a credit." },
      { name: "BookingDateTime", type: "UtcDateTime", note: "Date and time the bank booked the entry." },
      { name: "BankStatementLineStatus", type: "Enum", note: "Status of the statement line, such as booked or pending." },
      { name: "Reconciled", type: "Enum", note: "Whether the entry has been reconciled." },
      { name: "ReferenceNumber", type: "String", note: "Reference number given on the statement entry." },
      { name: "EntryReference", type: "String", note: "Entry reference from the bank statement." },
      { name: "Voucher", type: "String", note: "Voucher generated when the entry was posted." },
      { name: "SourceDocumentLine", type: "Int64", fkTarget: "SourceDocumentLine.RecId", note: "Source document line created from this entry." },
    ],
  },

  LedgerExchAdjHist: {
    name: "LedgerExchAdjHist",
    description: "One row is the history of a foreign currency revaluation run in the general ledger.",
    module: "General Ledger",
    fields: [
      { name: "Ledger", type: "Int64", note: "Ledger the revaluation was run for." },
      { name: "LegalEntity", type: "String", note: "Legal entity the revaluation was run in." },
      { name: "AccountingDate", type: "Date", note: "Accounting date of the revaluation." },
      { name: "FromDate", type: "Date", note: "Start date of the period being revalued." },
      { name: "ToDate", type: "Date", note: "End date of the period being revalued." },
      { name: "ExchangeRateDate", type: "Date", note: "Date of the exchange rate used for the revaluation." },
      { name: "MainAccountOptions", type: "Enum", note: "Which main accounts were revalued, such as all or balance sheet only." },
      { name: "CurrencySelection", type: "String", note: "Currency selection criteria used for the revaluation." },
      { name: "Reviewed", type: "Enum", note: "Whether the revaluation has been marked as reviewed." },
      { name: "SubledgerVoucher", type: "String", note: "Voucher generated by the revaluation." },
    ],
  },

  RouteOprTable: {
    name: "RouteOprTable",
    description: "The list of operation names. A route operation (RouteOpr) picks one of these; times and costs are on the relation records, not here.",
    module: "Production Control",
    fields: [
      { name: "OprId", type: "String", note: "Operation id used on route operations." },
      { name: "Name", type: "String", note: "Name of the operation." },
    ],
  },

  RouteCostCategory: {
    name: "RouteCostCategory",
    description: "Cost category for production: gives the hourly or piece cost and the ledger accounts for setup, run time or quantity.",
    module: "Production Control",
    fields: [
      { name: "CostCategoryId", type: "String", fkTarget: "CategoryTable.CategoryId", note: "Category id, shared with the general category list." },
      { name: "CostGroupId", type: "String", fkTarget: "BOMCostGroup.CostGroupId", note: "Cost group the amount is reported under in the cost breakdown." },
      { name: "CostPrice", type: "Real", note: "Cost price for the category; dated prices are kept in a separate table." },
      { name: "WIPIssueLedgerDimension", type: "Int64", fkTarget: "DimensionAttributeValueCombination.RecId", note: "Ledger account used when route consumption enters work in process." },
      { name: "WIPValuationLedgerDimension", type: "Int64", fkTarget: "DimensionAttributeValueCombination.RecId", note: "Ledger account that holds the work in process value." },
      { name: "ResourceIssueLedgerDimension", type: "Int64", fkTarget: "DimensionAttributeValueCombination.RecId", note: "Ledger account for resource consumption." },
    ],
  },

  WrkCtrResourceGroup: {
    name: "WrkCtrResourceGroup",
    description: "A group of resources at one site, planned together. Resources join it through dated membership records.",
    module: "Production Control",
    fields: [
      { name: "WrkCtrId", type: "String", fkTarget: "WrkCtrTable.WrkCtrId", note: "The resource record that stands for the group." },
      { name: "SiteId", type: "String", fkTarget: "InventSite.SiteId", note: "Site of the group; a production order finds resources only at its own site." },
      { name: "ProdUnitId", type: "String", fkTarget: "ProdUnitTable.ProdUnitId", note: "Production unit the group belongs to." },
      { name: "InputInventLocationId", type: "String", fkTarget: "InventLocation.InventLocationId", note: "Warehouse the materials are taken from." },
      { name: "InputWMSLocationId", type: "String", note: "Location the materials are taken from." },
      { name: "OutputInventLocationId", type: "String", fkTarget: "InventLocation.InventLocationId", note: "Warehouse for the output." },
      { name: "OutputWMSLocationId", type: "String", note: "Location for the output." },
      { name: "IsWorkCell", type: "Enum", note: "Whether the group is a lean work cell." },
    ],
  },

  TSTimesheetTable: {
    name: "TSTimesheetTable",
    description: "One timesheet header per worker and period, created when a worker saves a timesheet in timesheet entry.",
    module: "Project Management and Accounting",
    fields: [
      { name: "TimesheetNbr", type: "String", fkTarget: "TSTimesheetApprovalSummary.TimesheetNbr", note: "Timesheet number identifying the worker's timesheet." },
      { name: "Worker", type: "Int64", note: "Worker who owns and submits the timesheet." },
      { name: "Resource", type: "Int64", note: "Bookable resource linked to the worker for this timesheet." },
      { name: "PeriodFrom", type: "Date", note: "First date of the period covered by the timesheet." },
      { name: "PeriodTo", type: "Date", note: "Last date of the period covered by the timesheet." },
      { name: "ApprovalStatus", type: "Enum", note: "Current approval workflow state of the timesheet." },
      { name: "PostStatus", type: "Enum", note: "Whether timesheet hours have been transferred or posted." },
      { name: "ProjPeriodId", type: "String", fkTarget: "ProjPeriodTable.PeriodId", note: "Timesheet period that groups and controls this timesheet." },
      { name: "SourceDocumentHeader", type: "Int64", fkTarget: "SourceDocumentHeader.RecId", note: "Source document header generated for the timesheet." },
      { name: "IsWorkflowToBeResubmitted", type: "Enum", note: "Indicates the timesheet was returned and must be resubmitted." },
    ],
  },

  TSTimesheetLine: {
    name: "TSTimesheetLine",
    description: "One timesheet line for a project, category and activity on a timesheet, created when a worker enters line details.",
    module: "Project Management and Accounting",
    fields: [
      { name: "TimesheetNbr", type: "String", fkTarget: "TSTimesheetTable.TimesheetNbr", note: "Timesheet header this line belongs to." },
      { name: "LineNum", type: "Real", note: "Line number ordering the lines of the timesheet." },
      { name: "ProjId", type: "String", note: "Project the time on this line is charged to." },
      { name: "ProjectDataAreaId", type: "String", note: "Legal entity that owns the project on this line." },
      { name: "CategoryId", type: "String", note: "Project category classifying the work performed." },
      { name: "ActivityNumber", type: "String", note: "Activity or task the time was spent on." },
      { name: "Worker", type: "Int64", note: "Worker whose time is recorded on this line." },
      { name: "Resource", type: "Int64", note: "Bookable resource related to the line." },
      { name: "ApprovalStatus", type: "Enum", note: "Approval state of this timesheet line." },
      { name: "LinePropertyId", type: "String", note: "Line property that determines how the line is charged, such as billable or non-billable." },
    ],
  },

  TSTimesheetTrans: {
    name: "TSTimesheetTrans",
    description: "The hours of one day on a timesheet line; becomes a project hour transaction when the timesheet is posted.",
    module: "Project Management and Accounting",
    fields: [
      { name: "TimesheetNbr", type: "String", note: "Timesheet number this daily entry belongs to." },
      { name: "LineNum", type: "Real", note: "Line number relating the entry to its timesheet line." },
      { name: "TransId", type: "String", note: "Transaction identifier of the time entry." },
      { name: "JournalId", type: "String", fkTarget: "ProjJournalTable.JournalId", note: "Project journal the entry was transferred to." },
      { name: "PeriodDate", type: "Date", note: "Timesheet period date the hours are counted in." },
      { name: "ProjTransDate", type: "Date", note: "Date the project transaction is posted under." },
      { name: "Hours", type: "Real", note: "Number of hours recorded in this entry." },
      { name: "CostPrice", type: "Real", note: "Cost price per hour used to value the entry." },
      { name: "SalesPrice", type: "Real", note: "Sales price per hour used to bill the entry." },
      { name: "PostStatus", type: "Enum", note: "Whether the entry has been transferred or posted." },
    ],
  },

  ProjJournalTable: {
    name: "ProjJournalTable",
    description: "One project journal header such as an hour, fee or beginning balance journal, created when a user creates a journal.",
    module: "Project Management and Accounting",
    fields: [
      { name: "JournalId", type: "String", note: "Unique identifier of the project journal." },
      { name: "JournalNameId", type: "String", fkTarget: "ProjJournalName.JournalNameId", note: "Journal name that sets the numbering and posting rules." },
      { name: "JournalType", type: "Enum", note: "Type of project journal, such as hour, revenue or beginning balance." },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the journal is primarily for." },
      { name: "Worker", type: "Int64", note: "Worker the journal lines are recorded for." },
      { name: "Description", type: "String", note: "Description of the journal." },
      { name: "Posted", type: "Enum", note: "Whether the journal has been posted." },
      { name: "PostedDateTime", type: "UtcDateTime", note: "Date and time the journal was posted." },
      { name: "ProjTransDate", type: "Date", note: "Default transaction date for the journal lines." },
      { name: "NumOfLines", type: "Int", note: "Number of lines currently in the journal." },
    ],
  },

  ProjJournalTrans: {
    name: "ProjJournalTrans",
    description: "One line on a project journal, created when a user enters or imports lines before posting.",
    module: "Project Management and Accounting",
    fields: [
      { name: "JournalId", type: "String", fkTarget: "ProjJournalTable.JournalId", note: "Journal header this line belongs to." },
      { name: "LineNum", type: "Real", note: "Line number ordering the lines within the journal." },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the journal line is charged to." },
      { name: "CategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "Project category classifying the line." },
      { name: "ActivityNumber", type: "String", fkTarget: "smmActivities.ActivityNumber", note: "Activity the line relates to." },
      { name: "Worker", type: "Int64", note: "Worker the transaction is recorded for." },
      { name: "TransDate", type: "Date", note: "Date the journal line is recorded under." },
      { name: "Qty", type: "Real", note: "Quantity on the line, such as hours or units." },
      { name: "CostPrice", type: "Real", note: "Cost price per unit on the line." },
      { name: "SalesPrice", type: "Real", note: "Sales price per unit on the line." },
    ],
  },

  ProjProposalJour: {
    name: "ProjProposalJour",
    description: "One project invoice proposal header, created when a user creates a proposal for billable transactions on a project contract.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProposalId", type: "String", note: "Unique identifier of the invoice proposal." },
      { name: "ProjInvoiceProjId", type: "String", fkTarget: "ProjInvoiceTable.ProjInvoiceProjId", note: "Project contract the proposal is billed under." },
      { name: "ProjInvoiceId", type: "String", note: "Project invoice number assigned when the proposal is posted." },
      { name: "InvoiceAccount", type: "String", fkTarget: "CustTable.AccountNum", note: "Customer account that receives the invoice." },
      { name: "OrderAccount", type: "String", fkTarget: "CustTable.AccountNum", note: "Customer account that placed the order for the project." },
      { name: "InvoiceDate", type: "Date", note: "Invoice date used when the proposal is posted." },
      { name: "DueDate", type: "Date", note: "Payment due date of the invoice." },
      { name: "InvoiceAmount", type: "Real", note: "Total invoice amount in the invoice currency." },
      { name: "CurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the invoice proposal amounts." },
      { name: "InvoiceType", type: "Enum", note: "Whether the proposal bills an invoice, an on-account amount or a debit note." },
    ],
  },

  ProjProposalEmpl: {
    name: "ProjProposalEmpl",
    description: "One proposal line for an hour transaction included on a project invoice proposal, written when the proposal is built or refreshed.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProposalId", type: "String", fkTarget: "ProjProposalJour.ProposalId", note: "Invoice proposal header this line belongs to." },
      { name: "TransId", type: "String", fkTarget: "ProjEmplTrans.TransId", note: "Hour transaction being billed on this proposal line." },
      { name: "PSAContractLineNum", type: "String", fkTarget: "PSAContractLineItems.ContractLineNum", note: "Contract line the billed time is allocated to." },
      { name: "Txt", type: "String", note: "Description of the proposal line." },
      { name: "TaxAmount", type: "Real", note: "Tax amount for the proposal line." },
      { name: "TaxGroupId", type: "String", fkTarget: "TaxGroupHeading.TaxGroup", note: "Tax group applied to the line." },
      { name: "TaxItemGroupId", type: "String", fkTarget: "TaxItemGroupHeading.TaxItemGroup", note: "Tax item group applied to the line." },
      { name: "BookableResourceName", type: "String", note: "Name of the bookable resource whose time is billed." },
    ],
  },

  ProjProposalCost: {
    name: "ProjProposalCost",
    description: "One proposal line for a cost transaction included on a project invoice proposal, written when the proposal is built or refreshed.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProposalId", type: "String", fkTarget: "ProjProposalJour.ProposalId", note: "Invoice proposal header this line belongs to." },
      { name: "TransId", type: "String", fkTarget: "ProjCostTrans.TransId", note: "Cost transaction being billed on this proposal line." },
      { name: "PSAContractLineNum", type: "String", fkTarget: "PSAContractLineItems.ContractLineNum", note: "Contract line the billed cost is allocated to." },
      { name: "Txt", type: "String", note: "Description of the proposal line." },
      { name: "TaxAmount", type: "Real", note: "Tax amount for the proposal line." },
      { name: "TaxGroupId", type: "String", fkTarget: "TaxGroupHeading.TaxGroup", note: "Tax group applied to the line." },
      { name: "TaxItemGroupId", type: "String", fkTarget: "TaxItemGroupHeading.TaxItemGroup", note: "Tax item group applied to the line." },
      { name: "BookableResourceName", type: "String", note: "Name of the bookable resource associated with the cost." },
    ],
  },

  ProjProposalItem: {
    name: "ProjProposalItem",
    description: "One proposal line for an item transaction on a project invoice proposal, written when the proposal is built or refreshed.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProposalId", type: "String", fkTarget: "ProjProposalJour.ProposalId", note: "Invoice proposal header this line belongs to." },
      { name: "ProjTransId", type: "String", fkTarget: "ProjItemTrans.ProjTransId", note: "Item transaction being billed on this proposal line." },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item being billed on the proposal line." },
      { name: "ItemType", type: "Enum", note: "Type of item on the proposal line." },
      { name: "SalesId", type: "String", fkTarget: "SalesTable.SalesId", note: "Sales order linked to the billed item." },
      { name: "CustAccount", type: "String", fkTarget: "CustTable.AccountNum", note: "Customer account of the linked sales order." },
      { name: "PSAContractLineNum", type: "String", fkTarget: "PSAContractLineItems.ContractLineNum", note: "Contract line the billed item is allocated to." },
      { name: "TaxAmount", type: "Real", note: "Tax amount for the proposal line." },
      { name: "DeliverNow", type: "Real", note: "Quantity being delivered for the item on this line." },
      { name: "RemainAfter", type: "Real", note: "Remaining sales quantity after this proposal line." },
    ],
  },

  ProjProposalOnAcc: {
    name: "ProjProposalOnAcc",
    description: "One on-account proposal line on a project invoice proposal, written when the proposal is built or refreshed.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProposalId", type: "String", fkTarget: "ProjProposalJour.ProposalId", note: "Invoice proposal header this line belongs to." },
      { name: "TransId", type: "String", fkTarget: "ProjOnAccTrans.TransId", note: "On-account transaction being billed on this proposal line." },
      { name: "PSAContractLineNum", type: "String", fkTarget: "PSAContractLineItems.ContractLineNum", note: "Contract line the on-account amount is allocated to." },
      { name: "Txt", type: "String", note: "Description of the proposal line." },
      { name: "TaxAmount", type: "Real", note: "Tax amount for the proposal line." },
      { name: "TaxGroupId", type: "String", fkTarget: "TaxGroupHeading.TaxGroup", note: "Tax group applied to the line." },
      { name: "TaxItemGroupId", type: "String", fkTarget: "TaxItemGroupHeading.TaxItemGroup", note: "Tax item group applied to the line." },
      { name: "BookableResourceName", type: "String", note: "Name of the bookable resource associated with the line." },
    ],
  },

  ProjInvoiceEmpl: {
    name: "ProjInvoiceEmpl",
    description: "One posted project invoice line for an hour transaction, written when an invoice proposal is posted.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProjInvoiceId", type: "String", note: "Posted project invoice this line belongs to." },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the billed time was recorded on." },
      { name: "TransId", type: "String", note: "Original hour transaction being invoiced." },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker whose hours are billed on this line." },
      { name: "CategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "Project category of the invoiced time." },
      { name: "Qty", type: "Real", note: "Quantity of hours invoiced on this line." },
      { name: "LineAmount", type: "Real", note: "Invoice line amount in the transaction currency." },
      { name: "CurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the invoice line amount." },
      { name: "TransDate", type: "Date", note: "Transaction date of the invoiced time." },
      { name: "InvoiceDate", type: "Date", note: "Date the invoice was issued." },
    ],
  },

  ProjInvoiceCost: {
    name: "ProjInvoiceCost",
    description: "One posted project invoice line for a cost transaction, written when an invoice proposal is posted.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProjInvoiceId", type: "String", note: "Posted project invoice this line belongs to." },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the billed cost was recorded on." },
      { name: "TransId", type: "String", note: "Original cost transaction being invoiced." },
      { name: "CategoryId", type: "String", fkTarget: "ProjCategory.CategoryId", note: "Project category of the invoiced cost." },
      { name: "ActivityNumber", type: "String", fkTarget: "smmActivities.ActivityNumber", note: "Activity the invoiced cost relates to." },
      { name: "Qty", type: "Real", note: "Quantity of cost units invoiced on this line." },
      { name: "LineAmount", type: "Real", note: "Invoice line amount in the transaction currency." },
      { name: "CurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the invoice line amount." },
      { name: "TransDate", type: "Date", note: "Transaction date of the invoiced cost." },
      { name: "InvoiceDate", type: "Date", note: "Date the invoice was issued." },
    ],
  },

  ProjInvoiceItem: {
    name: "ProjInvoiceItem",
    description: "One posted project invoice line for an item transaction, written when an invoice proposal is posted.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProjInvoiceId", type: "String", note: "Posted project invoice this line belongs to." },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the billed item was recorded on." },
      { name: "ProjTransId", type: "String", note: "Original item transaction being invoiced." },
      { name: "ItemId", type: "String", fkTarget: "InventTable.ItemId", note: "Item billed on this invoice line." },
      { name: "ItemType", type: "Enum", note: "Type of item on the invoice line." },
      { name: "SalesId", type: "String", fkTarget: "SalesTable.SalesId", note: "Sales order linked to the invoiced item." },
      { name: "Qty", type: "Real", note: "Quantity of the item invoiced on this line." },
      { name: "LineAmount", type: "Real", note: "Invoice line amount in the transaction currency." },
      { name: "CurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the invoice line amount." },
      { name: "InvoiceDate", type: "Date", note: "Date the invoice was issued." },
    ],
  },

  ProjInvoiceOnAcc: {
    name: "ProjInvoiceOnAcc",
    description: "One posted project invoice line for an on-account amount, written when an invoice proposal is posted.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProjInvoiceId", type: "String", note: "Posted project invoice this line belongs to." },
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project the on-account amount belongs to." },
      { name: "TransId", type: "String", fkTarget: "ProjOnAccTrans.TransId", note: "Original on-account transaction being invoiced." },
      { name: "Amount", type: "Real", note: "On-account amount on the invoice line in the transaction currency." },
      { name: "AmountMST", type: "Real", note: "On-account amount converted to the accounting currency." },
      { name: "CurrencyId", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the on-account amount." },
      { name: "TransDate", type: "Date", note: "Transaction date of the on-account line." },
      { name: "InvoiceDate", type: "Date", note: "Date the invoice was issued." },
      { name: "CategoryId", type: "String", note: "Project category assigned to the on-account line." },
      { name: "TaxAmount", type: "Real", note: "Tax amount for the on-account invoice line." },
    ],
  },

  ProjControlPeriodTable: {
    name: "ProjControlPeriodTable",
    description: "One WIP and estimate control record for a project period, written when the estimate or WIP calculation is run for that period.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ControlId", type: "String", fkTarget: "ProjControl.ControlId", note: "Estimate this period record belongs to." },
      { name: "ProjId", type: "String", fkTarget: "ProjWIPTable.ProjId", note: "Revenue recognition project this period belongs to." },
      { name: "PeriodId", type: "String", fkTarget: "ProjPeriodTable.PeriodId", note: "Project period the calculation covers." },
      { name: "PeriodFrom", type: "Date", note: "Start date of the calculated period." },
      { name: "PeriodStatus", type: "Enum", note: "Status of the period record, such as created, posted, reversed or eliminated." },
      { name: "CompletePct", type: "Real", note: "Degree of completion used for revenue recognition in the period." },
      { name: "ContractValue", type: "Real", note: "Contract value used in the estimate calculation for the period." },
      { name: "WIPCost", type: "Real", note: "Work in process cost calculated for the period." },
      { name: "WIPAccruedTurnover", type: "Real", note: "Accrued turnover calculated for the period." },
    ],
  },

  ProjControlPeriodTrans: {
    name: "ProjControlPeriodTrans",
    description: "One posted estimate or revenue recognition amount for a project period, written when that period is posted.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ControlId", type: "String", note: "Estimate the amount belongs to." },
      { name: "ProjId", type: "String", fkTarget: "ProjWIPTable.ProjId", note: "WIP project the amount detail is calculated for." },
      { name: "TransId", type: "String", note: "Identifier of the WIP transaction detail line." },
      { name: "Version", type: "Int", note: "Calculation version the amount belongs to." },
      { name: "periodFrom", type: "Date", note: "Start date of the period the amount belongs to." },
      { name: "TransType", type: "Enum", note: "Transaction type the WIP amount is grouped by, such as hour, revenue or cost." },
      { name: "WIPType", type: "Enum", note: "WIP category the amount belongs to, such as cost or accrued turnover." },
      { name: "Amount", type: "Real", note: "Calculated WIP amount on this detail line." },
      { name: "CostRefRecId", type: "Int64", note: "Reference to the cost transaction the amount was derived from." },
      { name: "SaleRefRecId", type: "Int64", note: "Reference to the sales transaction the amount was derived from." },
    ],
  },

  ProjWIPTable: {
    name: "ProjWIPTable",
    description: "One revenue recognition (estimate) project: it groups the projects whose work in process and revenue are calculated together.",
    module: "Project Management and Accounting",
    fields: [
      { name: "ProjId", type: "String", fkTarget: "ProjTable.ProjId", note: "Project registered for WIP calculation." },
      { name: "ControlId", type: "String", fkTarget: "ProjControl.ControlId", note: "WIP control setup linked to this project." },
      { name: "PeriodId", type: "String", fkTarget: "ProjPeriodTable.PeriodId", note: "Project period assigned to the WIP project." },
      { name: "Description", type: "String", note: "Description of the WIP project record." },
      { name: "ProjRevenueProfileId", type: "String", note: "Revenue recognition profile used for the WIP project." },
      { name: "WIPEliminated", type: "Enum", note: "Indicates the project's WIP has been eliminated." },
      { name: "IsContractLineUsed", type: "Enum", note: "Indicates WIP is calculated per contract line for this project." },
      { name: "SeparateContractValFromBillingMilestones", type: "Enum", note: "Indicates contract value is kept separate from billing milestones." },
    ],
  },

  HcmEmploymentDetail: {
    name: "HcmEmploymentDetail",
    description: "Employment detail record holding the worker's start, last day worked and transition information for one employment, written when the employment is created or updated.",
    module: "Human Resources",
    fields: [
      { name: "Employment", type: "Int64", fkTarget: "HcmEmployment.RecId", note: "The employment record these worker start, transition and notice details belong to." },
      { name: "WorkerStartDate", type: "UtcDateTime", note: "Date the worker started in this employment." },
      { name: "AdjustedWorkerStartDate", type: "UtcDateTime", note: "Adjusted start date used when the original start date differs from the effective one." },
      { name: "LastDateWorked", type: "UtcDateTime", note: "Last day the worker actually worked in the employment." },
      { name: "TransitionDate", type: "UtcDateTime", note: "Date the employment transition takes effect, such as a termination date." },
      { name: "TransitionReasonCode", type: "Int64", fkTarget: "HcmReasonCode.RecId", note: "Reason code explaining why the employment transition occurred." },
      { name: "BenefitEmploymentStatus", type: "Enum", note: "Employment status used for benefits eligibility, such as employed, retired or terminated." },
      { name: "BenefitEmploymentType", type: "Int64", note: "Worker type used for benefits, for example employee or contractor." },
      { name: "EmployerNoticeAmount", type: "Int", note: "Notice period the employer must give, expressed in the employer notice unit." },
      { name: "WorkerNoticeAmount", type: "Int", note: "Notice period the worker must give, expressed in the worker notice unit." },
    ],
  },

  HRMCompEventLine: {
    name: "HRMCompEventLine",
    description: "One line of a compensation event recording target, guideline and recommended amounts for a worker's compensation plan, written when the event is processed.",
    module: "Human Resources",
    fields: [
      { name: "EventId", type: "String", fkTarget: "HRMCompEvent.EventId", note: "Compensation event this line belongs to." },
      { name: "Worker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker the compensation line applies to." },
      { name: "Position", type: "Int64", fkTarget: "HcmPosition.RecId", note: "Position the worker held for this compensation line." },
      { name: "LineNum", type: "Real", note: "Line number ordering the records within the compensation event." },
      { name: "FixedPlanId", type: "String", fkTarget: "HRMCompFixedPlanTable.PlanId", note: "Fixed compensation plan being awarded on this line." },
      { name: "VariablePlanId", type: "String", fkTarget: "HRMCompVarPlanTable.PlanId", note: "Variable compensation plan being awarded on this line." },
      { name: "AmountGuideline", type: "Real", note: "Guideline amount suggested for the award." },
      { name: "AmountRecommend", type: "Real", note: "Amount recommended for the worker's award." },
      { name: "AmountTarget", type: "Real", note: "Target amount planned for the award." },
      { name: "CurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency the compensation amounts on this line are expressed in." },
    ],
  },

  smmActivities: {
    name: "smmActivities",
    description: "One activity: an appointment, task or event. Service management uses it for the visit that is planned on the dispatch board.",
    module: "Sales and Marketing",
    fields: [
      { name: "ActivityNumber", type: "String", note: "Activity id; other documents point to it." },
      { name: "Purpose", type: "String", note: "Short text shown as the activity title." },
      { name: "StartDateTime", type: "UtcDateTime", note: "Planned start; the dispatch board draws the activity from here." },
      { name: "EndDateTime", type: "UtcDateTime", note: "Planned end." },
      { name: "ActualEndDateTime", type: "UtcDateTime", note: "When the activity was really finished." },
      { name: "ResponsibleWorker", type: "Int64", fkTarget: "HcmWorker.RecId", note: "Worker who does the job; assigning a technician on the dispatch board fills this field." },
      { name: "Dispatched", type: "Enum", note: "Whether the activity has been dispatched." },
      { name: "Closed", type: "Enum", note: "Whether the activity is closed." },
      { name: "Location", type: "String", note: "Place of the appointment." },
      { name: "TypeId", type: "String", fkTarget: "smmActivityTypeGroup.TypeId", note: "Activity type." },
    ],
  },

  SMASubscriptionGroup: {
    name: "SMASubscriptionGroup",
    description: "Settings shared by a set of subscriptions: how often to invoice and whether revenue is accrued.",
    module: "Service Management",
    fields: [
      { name: "GroupId", type: "String", note: "Subscription group id." },
      { name: "Name", type: "String", note: "Name of the group." },
      { name: "InvoicePeriodcode", type: "String", fkTarget: "ProjPeriodTable.PeriodId", note: "Billing period; without period lines in the chosen range no fee is created." },
      { name: "AccueRevenue", type: "Enum", note: "Whether revenue is accrued instead of recognized with the invoice." },
      { name: "AccuedPeriodcode", type: "String", fkTarget: "ProjPeriodTable.PeriodId", note: "Accrual period; required when revenue is accrued." },
    ],
  },

  SMAServiceObjectGroup: {
    name: "SMAServiceObjectGroup",
    description: "Required grouping of service objects, set up before the first object.",
    module: "Service Management",
    fields: [
      { name: "ServiceObjectGroup", type: "String", note: "Group id on each service object." },
      { name: "Description", type: "String", note: "Name of the group." },
    ],
  },

  ReturnDispositionCode: {
    name: "ReturnDispositionCode",
    description: "A list of decisions for returned goods. The code is chosen per return line, often at arrival.",
    module: "Sales and Marketing",
    fields: [
      { name: "DispositionCodeId", type: "String", note: "Code used on the return line." },
      { name: "Description", type: "String", note: "Name of the code." },
      { name: "DispositionAction", type: "Enum", note: "What the system does with the goods, such as credit only, scrap or replace." },
    ],
  },

  CustCollectionLetterTrans: {
    name: "CustCollectionLetterTrans",
    description: "One overdue transaction on a collection letter; the letter itself is CustCollectionLetterJour.",
    module: "Accounts Receivable",
    fields: [
      { name: "CollectionLetterNum", type: "String", fkTarget: "CustCollectionLetterJour.CollectionLetterNum", note: "The letter this line is printed on." },
      { name: "CustTransId", type: "Int64", fkTarget: "CustTrans.RecId", note: "The customer transaction that is overdue." },
      { name: "CustTransOpenRecId", type: "Int64", note: "The open part of that transaction." },
      { name: "AccountNum", type: "String", fkTarget: "CustTable.AccountNum", note: "Customer account." },
      { name: "Invoice", type: "String", note: "Invoice number shown on the letter." },
      { name: "DueDate", type: "Date", note: "Due date that was missed." },
      { name: "RemainAmount", type: "Real", note: "Amount still open when the letter was made." },
      { name: "CollectionLetterCode", type: "Enum", note: "Step in the letter sequence." },
      { name: "CurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the open amount." },
    ],
  },

  CustInterestTrans: {
    name: "CustInterestTrans",
    description: "One line of an interest note: the interest for one overdue transaction and period.",
    module: "Accounts Receivable",
    fields: [
      { name: "InterestNote", type: "String", fkTarget: "CustInterestJour.InterestNote", note: "The interest note this line belongs to." },
      { name: "CustTransId", type: "Int64", fkTarget: "CustTrans.RecId", note: "The customer transaction that interest is charged on." },
      { name: "Invoice", type: "String", note: "Invoice number of that transaction." },
      { name: "DueDate", type: "Date", note: "Due date that was missed." },
      { name: "CalcFrom", type: "Date", note: "First day the interest is counted from." },
      { name: "InterestDays", type: "Int", note: "Number of days interest is charged for." },
      { name: "InterestAmount", type: "Real", note: "Interest on this line." },
      { name: "RemainAmount", type: "Real", note: "Open amount the interest is based on." },
      { name: "CurrencyCode", type: "String", fkTarget: "Currency.CurrencyCode", note: "Currency of the line." },
    ],
  },

  CustInterest: {
    name: "CustInterest",
    description: "One row defines a customer interest code used to calculate interest on overdue customer balances.",
    module: "Accounts Receivable",
    fields: [
      { name: "InterestCode", type: "String", note: "Code identifying the customer interest setup." },
      { name: "Txt", type: "String", note: "Description of the interest code." },
      { name: "CustInterestType", type: "Enum", note: "Whether the interest code uses a single rate or multiple rates." },
    ],
  },

  PaymTerm: {
    name: "PaymTerm",
    description: "One row is a terms of payment setup that sets due dates, payment method and payment schedule for customers and vendors.",
    module: "Accounts Receivable",
    fields: [
      { name: "PaymTermId", type: "String", note: "Code identifying the terms of payment." },
      { name: "Description", type: "String", note: "Description of the terms of payment." },
      { name: "PaymMethod", type: "Enum", note: "How the due date is calculated, such as net days, current month or cut-off date." },
      { name: "NumOfDays", type: "Int", note: "Number of days added to the due date." },
      { name: "NumOfMonths", type: "Int", note: "Number of months added to the due date." },
      { name: "CutOffDay", type: "Int", note: "Day of the month used as cut-off when the payment method uses a cut-off date." },
      { name: "PaymDayId", type: "String", fkTarget: "PaymDay.PaymDayId", note: "Payment day that defines allowed payment dates." },
      { name: "PaymSched", type: "String", fkTarget: "PaymSched.Name", note: "Payment schedule linked to the terms of payment." },
      { name: "CustomerUpdateDueDate", type: "Enum", note: "How open customer due dates are updated when the terms change." },
      { name: "VendorUpdateDueDate", type: "Enum", note: "How open vendor due dates are updated when the terms change." },
    ],
  },

  InventTransferJour: {
    name: "InventTransferJour",
    description: "One posted shipment or receipt of a transfer order. An order shipped in two parts has two shipment rows.",
    module: "Inventory Management",
    fields: [
      { name: "TransferId", type: "String", fkTarget: "InventTransferTable.TransferId", note: "The transfer order." },
      { name: "VoucherId", type: "String", note: "Voucher of the posting; also found on the inventory transactions." },
      { name: "UpdateType", type: "Enum", note: "Whether the row is a shipment or a receipt." },
      { name: "TransDate", type: "Date", note: "Posting date." },
      { name: "InventLocationIdFrom", type: "String", fkTarget: "InventLocation.InventLocationId", note: "Warehouse the goods leave." },
      { name: "InventLocationIdTo", type: "String", fkTarget: "InventLocation.InventLocationId", note: "Warehouse the goods go to." },
      { name: "InventLocationIdTransit", type: "String", fkTarget: "InventLocation.InventLocationId", note: "Warehouse that holds the goods on the way." },
      { name: "TrackingId", type: "String", note: "Tracking number of the shipment." },
    ],
  },

  InventCountGroup: {
    name: "InventCountGroup",
    description: "A counting group: decides when items in it are due for counting. It is assigned per item and warehouse.",
    module: "Inventory Management",
    fields: [
      { name: "CountGroupId", type: "String", note: "Group id." },
      { name: "Name", type: "String", note: "Name of the group." },
      { name: "CountCode", type: "Enum", note: "What triggers a count, for example a fixed period or zero stock." },
      { name: "CountPeriod", type: "Int", note: "Days between counts when a period is used." },
    ],
  },

  EcoResStorageDimensionGroupItem: {
    name: "EcoResStorageDimensionGroupItem",
    description: "Assigns a storage dimension group to a released product in one company.",
    module: "Product Information Management",
    fields: [
      { name: "ItemId", type: "String", note: "The released product." },
      { name: "ItemDataAreaId", type: "String", note: "Company of the released product." },
      { name: "StorageDimensionGroup", type: "Int64", fkTarget: "EcoResStorageDimensionGroup.RecId", note: "The group that says whether site, warehouse, location and license plate are used." },
    ],
  },

  EcoResTrackingDimensionGroupItem: {
    name: "EcoResTrackingDimensionGroupItem",
    description: "Assigns a tracking dimension group to a released product in one company.",
    module: "Product Information Management",
    fields: [
      { name: "ItemId", type: "String", note: "The released product." },
      { name: "ItemDataAreaId", type: "String", note: "Company of the released product." },
      { name: "TrackingDimensionGroup", type: "Int64", fkTarget: "EcoResTrackingDimensionGroup.RecId", note: "The group that says whether batch, serial number and owner are used." },
    ],
  },

  WHSReservationHierarchyElement: {
    name: "WHSReservationHierarchyElement",
    description: "One level of a reservation hierarchy. Levels above the location must be known on the order; the warehouse picks the levels below it.",
    module: "Warehouse Management",
    fields: [
      { name: "ReservationHierarchy", type: "Int64", note: "The hierarchy this level belongs to." },
      { name: "DimensionFieldId", type: "Int", note: "The inventory dimension at this level." },
      { name: "ReservationHierarchyLevel", type: "Int", note: "Order of the level, starting at the top." },
    ],
  },
}

/** Every table the dataset knows about: stage-referenced tables plus full defs.
 *  A stage may reference a table that has no def (CustInterest, PaymTerm), so the
 *  union is the real population and every UI count must read this, never a subset.
 *  Frozen: sort() is applied once here so consumers cannot reorder shared state. */
export const allTableNames: readonly string[] = Object.freeze(
  Array.from(
    new Set([
      ...flows.flatMap((flow) => flow.stages.flatMap((stage) => stage.tables)),
      ...Object.keys(tableDefs),
    ])
  ).sort()
)
