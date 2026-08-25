<?php

include('../connection.php');
include("customer_action.php");
?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Universal Admin</title>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
</head>

<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Agreement View</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="right" valign="top" bgcolor="#F2FAFD">&nbsp;<!--<a href="admin_agreement_details.php"><img src="images/new_ico/add.jpg" alt="img" width="25" height="25" border="0" /></a><a href="admin_agreement_details.php"> </a>--> </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
        <form name="form1" method="post" action="">
									<table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="102%" class="tablebor">
<tr>
											<td align="left" width="16%" class="formtxt">Vendor Name</td>
						    <td align="left" width="13%" class="formtxt">Zone</td>
						    <td align="left" width="11%" class="formtxt">Rate</td>
				      <td align="left" width="12%" class="formtxt">Weight</td>
				      <td align="left" width="12%" class="formtxt">Discount</td>
                      <td align="left" width="11%" class="formtxt">price</td>
				      <td align="left" width="13%" class="formtxt">Fuel Charge</td>
			      <td width="12%" align="left" class="formtxt">Actions</td>
									  </tr>
										<tr><td colspan="8"><hr style="color:#F4F4F4;" /></td></tr>
										
													<tr>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>													
														<td colspan="2" align="left">														</td>
													</tr>
													 
												<?php
						$select = "select ag.*,ve.* from t_agree_details AS ag LEFT JOIN t_vendor_details AS ve ON ag.f_fuelcharge=ve.f_vendor_id";
											$qry = mysql_query($select);
											while($fetch = mysql_fetch_array($qry)){
											?>
												<tr>
													<td align="left" class="innerformtxt"><?php echo $fetch['f_vendor_name']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_zone']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_rate']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_weight']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_discount']; ?></td>
                                                  <td align="left" class="innerformtxt"><?php echo $fetch['f_price']; ?></td>												
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_fuelcharge']; ?></td>
											  <td align="left">
														<?php 
															if($fetch['f_astatus'] == "Active"){ ?>
																<a href="admin_agreement_view.php?id1=<?php echo $fetch['f_agree_id'];?>&amp;ac=InActive&pid=<?php echo $_REQUEST['f_agree_id'];?>"><img src="images/new_ico/right.jpg" width="15" height="15"  border="0" title="Deactive" onClick="return confirm('Do you really want to Deactivate?');" /></a>
															<?php } else{ ?>
																<a href="admin_agreement_view.php?id1=<?php echo $fetch['f_agree_id'];?>&amp;ac=Active&pid=<?php $_REQUEST['f_agree_id'];?>"><img src="images/new_ico/fals.jpg" width="25" height="25"  border="0" title="Active" onClick="return confirm('Do you really want to Activate?');" /></a>
															<?php }
														?>
														<a href="admin_agreement_details_edit.php?id1=<?php echo $fetch['f_agree_id']; ?>"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="Edit" alt="Edit" /></a>													</td>
									  </tr>
												 
											<?php } 
										?>
									</table>
								  </form></td>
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
