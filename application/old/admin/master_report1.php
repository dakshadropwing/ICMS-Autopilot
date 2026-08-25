<?php
ob_start();
session_start();
include('../connection.php');


                                 $idd=$_GET['id'];							 
								
								$search="select sh.*,ve.*,cu.*,de.*,aw.* from t_ship_details AS sh LEFT JOIN t_vendor_details AS ve ON sh.f_vendornam=ve.f_vendor_id LEFT JOIN t_cust_details AS cu ON cu.f_cust_id =sh.f_company LEFT JOIN t_dest_new AS de ON de.f_did=sh.f_destination LEFT JOIN t_booknumber AS aw ON aw.f_bookid = sh.f_awb_no where sh.f_ship_id='$idd'";
								$qr=mysql_query($search);
								$res=mysql_fetch_array($qr);
								
								$awb=$res['f_awbno'];
								$ven=$res['f_vendor'];
								$cust=$res['f_cust_name'];
								$cus=$res['f_comp_name'];
								$ship=$res['f_shipper_name'];
								$shipno=$res['f_sphone'];
								$consi=$res['f_consignee_name'];
								$conno=$res['f_cphone'];
								$ori=$res['f_origin'];
								$dest=$res['f_destname'];
								$fno=$res['f_fwd_no'];
								$fsit=$res['f_site'];
								$dd=$res['f_booking_date'];
								$stuff=$res['f_stuff_type'];
								$pieces=$res['f_pieces'];								
								$weit=$res['f_charged_weight'];
								$tax=$res['f_servicetaxam'];
								$discoun=$res['f_discount'];
								
								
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Master Report</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form" name="form1" method="post" action="">
          <br /><table width="365" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td width="148" height="30" class="formtxt">Awb No</td>
              <td width="23" class="formtxt">;</td>
              <td width="194" height="30" class="innerformtxt"><?php echo $awb ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Company Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $cus ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Customer Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $cust ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Shipper Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $ship ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Ship.Phone</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $shipno ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Consinee Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $consi ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Con.Phone</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $conno ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Origin</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $ori ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Vendor Name</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $ven ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Destination</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $dest ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Fwd Site</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $fsit ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Fwd No</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $fno ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Stuff Type</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $stuff ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">No of Pieces</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $pieces ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Weight</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $weit ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Service Tax</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $tax ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Discount</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $discoun ;?></td>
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
            <tr>
              <td height="30" class="formtxt">Booking Date</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $dd ;?></td>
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
