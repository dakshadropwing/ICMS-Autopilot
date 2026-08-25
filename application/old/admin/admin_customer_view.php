<?php
include("session_making.php");
include('../connection.php');
include('customer_action.php');
?>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />


<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Customer View</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="right" valign="middle" bgcolor="#F2FAFD"><a href="admin_customer_details.php"><img src="images/new_ico/add.jpg" alt="img" width="15" height="15" border="0" title="add"/></a><a href="admin_customer_details.php"></a></td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form name="form1" method="post" action="">
									<table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="100%" class="tablebor">
<tr>
											<td align="left" width="16%" class="formtxt">Cust Name</td>
				      <td align="left" width="16%" class="formtxt">Comp Name</td>
						    <td align="left" width="16%" class="formtxt">Phone</td>
						    <td align="left" width="25%" class="formtxt">E-Mail</td>
				      <td align="left" width="13%" class="formtxt">Agreement date</td>
                      <td align="left" width="0%" class="formtxt">&nbsp;</td>
				      <td width="14%" align="left" class="formtxt">Actions</td>
									  </tr>
										<tr><td colspan="7"><hr style="color:#F4F4F4;" /></td></tr>
										
													<tr>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>													
														<td align="left">
															
														</td>
													</tr>
													 
												<?php
											$select = "select * from t_cust_details";
											$qry = mysql_query($select);
											while($fetch = mysql_fetch_array($qry)){
											?>
												<tr>
													<td align="left" class="innerformtxt"><?php echo $fetch['f_cust_name']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_comp_name']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_phone']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_mail']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_agree_date']; ?></td>
                                                  <td align="left" class="fonttab">&nbsp;</td>												
											  <td align="left">
														<?php 
															if($fetch['f_status'] == "Active"){ ?>
																<a href="admin_customer_view.php?id=<?php echo $fetch['f_cust_id'];?>&amp;act=InActive&pid=<?php echo $_REQUEST['f_cust_id'];?>"><img src="images/new_ico/right.jpg" width="20" height="20"  border="0" title="Deactive" onClick="return confirm('Do you really want to Deactivate?');" /></a>
															<?php } else{ ?>
																<a href="admin_customer_view.php?id=<?php echo $fetch['f_cust_id'];?>&amp;act=Active&pid=<?php $_REQUEST['f_cust_id'];?>"><img src="images/new_ico/fals.jpg" width="20" height="20"  border="0" title="Active" onClick="return confirm('Do you really want to Activate?');" /></a>
															<?php }
														?>
														<a href="admin_customer_details_edit.php?id=<?php echo $fetch['f_cust_id']; ?>"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="Edit" alt="Edit" /></a>													</td>
									  </tr>
												 
											<?php } 
										?>
									</table></form>          </td>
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
