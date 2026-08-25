<?php
include('../connection.php');

                               $idd=$_GET['id'];
								 
								
							//echo	$qry = "select cu.*,sh.*,iv.* from t_cust_details AS cu LEFT JOIN t_ship_details AS sh ON cu.f_cust_id=sh.f_customer LEFT JOIN t_invoice AS iv ON cu.f_cust_id=iv.f_custno where sh.f_ship_id='$idd'";
							 $qry= "select sh.*,inv.*,cu.*,de.*,aw.* from t_ship_details AS sh LEFT JOIN t_invoice AS inv ON sh.f_company='inv.f_companyname' LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_company LEFT JOIN t_dest_new AS de ON de.f_did=sh.f_destination LEFT JOIN t_booknumber AS aw ON aw.f_bookid=sh.f_awb_no where sh.f_ship_id='$idd'";
								$qr=mysql_query($qry);
								$res=mysql_fetch_array($qr);
								
								$awb=$res['f_awbno'];
								$inn=$res['f_inno'];
								$ship=$res['f_shipper_name'];
								$cus=$res['f_cust_name'];
								$comp=$res['f_comp_name'];
								$addr=$res['f_address'];
								$pho=$res['f_phone'];								
								$bdat=$res['f_booking_date'];
								$vfrom=$res['f_valid_from'];
								$vupto=$res['f_valid_upto'];
								$ori=$res['f_origin'];
								$dest=$res['f_destname'];
								$chweit=$res['f_charged_weight'];
								$char=$res['f_charge'];
								$tamo=$res['f_total_amount'];
								
								

?>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF">
  <tr>
    <td align="center" valign="top"><?php include("session_making.php");?></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Invoice Report</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form" name="form1" method="post" action="invoice_print.php">
          <br /><table width="365" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td width="148" height="30" class="formtxt">Awb No</td>
              <td width="23" class="formtxt">;</td>
              <td width="194" height="30" class="innerformtxt"><?php echo $awb ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Invoice No</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $inn ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Shipper Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $ship ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Customer Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $cus ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Company Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $comp ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Address</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $addr ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Phone</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $pho ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Booking Date</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $bdat ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Valid From</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $vfrom ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Valid Upto</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $vupto ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Origin</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $ori ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Destination</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $dest ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Weight</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $chweit ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Charges</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $char ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Totol</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $tamo ;?></td>
            </tr>
          </table>
<br />
            </form>
        </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
