<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">

<html xmlns="http://www.w3.org/1999/xhtml">

<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Universal Admin</title>
<link href="../../uniex-new/admin/stylesheet.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script language="JavaScript" type="text/javascript">

<!--

function mmLoadMenus() {

  if (window.mm_menu_0408152215_0) return;

       window.mm_menu_0408152215_0 = new Menu("root",119,27,"Arial, Helvetica, sans-serif",13,"#CCCCCC","#FFFFFF","#063263","#689ACD","left","middle",3,0,1000,-5,7,true,false,true,0,false,false);

  mm_menu_0408152215_0.addMenuItem("Customers","location='admin_customer_view.php'");
  mm_menu_0408152215_0.addMenuItem("Agreements","location='admin_agreement_view.php'");
  mm_menu_0408152215_0.addMenuItem("Shipments","location='admin_shipment_view.php'");
  mm_menu_0408152215_0.addMenuItem("Payments","location='admin_payment_view.php'");
  /*mm_menu_0408152215_0.addMenuItem("Announcement","location='staff_announce.php'");*/

   mm_menu_0408152215_0.hideOnMouseOut=true;

   mm_menu_0408152215_0.bgColor='#555555';

   mm_menu_0408152215_0.menuBorder=1;

   mm_menu_0408152215_0.menuLiteBgColor='#FFFFFF';

   mm_menu_0408152215_0.menuBorderBgColor='#777777';

    window.mm_menu_0408154559_0 = new Menu("root",115,27,"Arial, Helvetica, sans-serif",13,"#CCCCCC","#FFFFFF","#063263","#689ACD","left","middle",3,0,1000,-5,7,true,false,true,0,false,false);

  mm_menu_0408154559_0.addMenuItem("Invoice","location='admin_invoice_view.php'");

  mm_menu_0408154559_0.addMenuItem("Manifest","location='admin_manifest_view.php'");

 /* mm_menu_0408154559_0.addMenuItem("Receipt","location='reciept_view.php'");

  mm_menu_0408154559_0.addMenuItem("Statement","location='accounts_stmt.php'");*/

   mm_menu_0408154559_0.hideOnMouseOut=true;

   mm_menu_0408154559_0.bgColor='#555555';

   mm_menu_0408154559_0.menuBorder=1;

   mm_menu_0408154559_0.menuLiteBgColor='#FFFFFF';

   mm_menu_0408154559_0.menuBorderBgColor='#777777';

    window.mm_menu_0416174932_0 = new Menu("root",124,18,"Arial",12,"#CCCCCC","#FFFFFF","#063263","#689ACD","left","middle",3,0,1000,-5,7,true,false,true,0,false,false);

  mm_menu_0416174932_0.addMenuItem("Invoice Generation/Printing","location='admin_invoice_report.php'");

  mm_menu_0416174932_0.addMenuItem("Mainfest","location='admin_manifest_report.php'");

  mm_menu_0416174932_0.addMenuItem("Individual","location='announce_report.php'");  

   mm_menu_0416174932_0.hideOnMouseOut=true;

   mm_menu_0416174932_0.bgColor='#555555';

   mm_menu_0416174932_0.menuBorder=1;

   mm_menu_0416174932_0.menuLiteBgColor='#FFFFFF';

   mm_menu_0416174932_0.menuBorderBgColor='#777777';



mm_menu_0416174932_0.writeMenus();

} // mmLoadMenus()

//-->

</script>
<script language="JavaScript" src="../../uniex-new/admin/mm_menu.js"></script>
</head>



<body>

<script language="JavaScript1.2">mmLoadMenus();</script>

<table width="900" height="69" border="0" align="center" cellpadding="0" cellspacing="0">

<tr>
               <td colspan="3" align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
                 <tr>
                   <td width="1%" align="left" valign="top" class="banlft">&nbsp;</td>
                   <td width="99%" align="left" valign="middle" class="banbg"><img src="images/new_ico/logo.jpg" width="208" height="100" /></td>
                   <td width="0%" align="left" valign="top" class="banrit">&nbsp;</td>
                 </tr>
               </table></td>
  </tr>
             <tr>

               <td height="44" align="left" valign="bottom" bgcolor="#E7E7E7">
               <ul id="navmenu">
  <li><!--<a href="#">MASTER</a>-->
  <ul>
  		<li><a href="admin_staff_view.php">Staff Registration</a></li>
        <li><a href="admin_vendor_view.php">Vendor Details</a></li>
        <li><a href="admin_tax_view.php">Service Tax</a></li>
        <li><a href=""></a></li>
  </ul>
  </li>
  <li><a href="#">TRANSACTION</a>
  <ul>
  		<li><a href="admin_customer_view.php">Customer Entry</a></li>
        <li><a href="admin_booklet_details.php">Booklets Entry</a></li>
        <li><a href="admin_shipment_view.php">AirWay Bill Entry</a></li>
        <li><a href="admin_payment_view.php">Payment Entry</a></li>
		<li><a href="tracking.php">Tracking Entry</a></li>
  </ul>
  </li>
  <li><a href="#">GENERATION</a>
  <ul>
  		<li><a href="admin_invoice_details.php">Invoice</a></li>
        <li><a href="admin_mfest_details.php">Manifest</a></li>
  </ul>
  </li>
  <li><!--<a href="#">REPORTS</a>-->
  <ul>
  		<li><a href="invoice_report.php">Invoice Report</a></li>
        <li><a href="manifest_report.php">Manifest Report</a></li>
        <li><a href="cash_report.php">Cash Report</a></li>
        <li><a href="master_report.php">Master Report</a></li>
        <li><a href="customer_report.php">Customer Report</a></li>
  </ul>
  </li>
               </ul>
               </td>

               <td width="19%" align="left" valign="middle" bgcolor="#e7e7e7">&nbsp;</td>

               <td width="24%" align="right" valign="middle" bgcolor="#E7E7E7">
               <a href="staff_home_page.php" ><img src="images/new_img/home.png" width="35" height="35" border="0" /></a>
               <a href="logout_action.php" ><img src="images/new_img/log_out.png" width="40" height="40" border="0" /></a></td>
  </tr>
</table>
