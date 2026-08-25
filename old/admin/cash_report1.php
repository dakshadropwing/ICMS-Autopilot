<?php
include('../connection.php');

                               $idd=$_REQUEST['id'];
								 
								
							//echo	$qry = "select cu.*,sh.*,iv.* from t_cust_details AS cu LEFT JOIN t_ship_details AS sh ON cu.f_cust_id=sh.f_customer LEFT JOIN t_invoice AS iv ON cu.f_cust_id=iv.f_custno where sh.f_ship_id='$idd'";
							 $qry= "select sh.*,cu.*,aw.* from t_ship_details AS sh LEFT JOIN t_cust_details AS cu ON sh.f_company=cu.f_cust_id LEFT JOIN t_booknumber AS aw ON aw.f_bookid=sh.f_awb_no where f_ship_id='$idd'";
								$qr=mysql_query($qry);
								$res=mysql_fetch_array($qr);
								
								$awb=$res['f_awbno'];								
								$comp=$res['f_comp_name'];
								$tamo=$res['f_total_amount'];
								
								$paymod=$res['f_paymode'];
								$cheno=$res['f_chequeno'];								
								$payable=$res['f_payable'];
								$balanc=$res['f_balance'];
								$extra=$res['f_extraam'];
								$ddt=$res['f_dudate'];
								
								
								
								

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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Cash Report</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form" name="form1" method="post" action="">
          <br /><table width="365" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td height="30" class="formtxt">Awb No</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $awb ;?></td>
            </tr>
            <tr>
              <td width="148" height="30" class="formtxt">Company Name</td>
              <td width="23" height="30" class="formtxt">;</td>
              <td width="194" height="30" class="innerformtxt"><?php echo $comp ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Total Amount</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $tamo ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Payment Mode</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $paymod ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Cheque No</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $cheno ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Payable Amount</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $payable ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Balance Amount</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $balanc ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Extra Amount</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $extra ;?></td>
            </tr>
            <tr>
              <td height="30" class="formtxt">Date</td>
              <td height="30" class="formtxt">;</td>
              <td height="30" class="innerformtxt"><?php echo $ddt ;?></td>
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
